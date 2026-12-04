// Shared page shell: theme, sidebar, status helper and toasts. Load it in <head>, after auth.js:
//   <link rel="stylesheet" href="theme.css">
//   <script src="auth.js"></script>
//   <script src="shell.js"></script>
// A page puts its content in <main class="main">; the sidebar is added next to it.
(function () {
  // Every page link lives here. Renaming a page or adding one is a one-line change.
  // Icons are stroke paths for svg() below (24x24 grid), drawn at 18px next to each link.
  const ICONS = {
    // App logo: a two-door wardrobe ("dolaby" means "my wardrobe").
    brand: [
      'M5 2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
      'M12 2v18',
      'M9.5 10v3',
      'M14.5 10v3',
      'M6 20v2',
      'M18 20v2',
    ],
    // Coat hanger.
    closet: [
      'M12 7a2.5 2.5 0 1 0-2.5-2.5',
      'M12 7v3',
      'M12 10L3 17.5a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 10z',
    ],
    // T-shirt.
    outfits: [
      'M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
    ],
    // Washing machine: body, door, two knobs.
    laundry: [
      'M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
      'circle:12,13,5',
      'M7 6h.01',
      'M11 6h.01',
    ],
    // Iron: sole plate, body and handle.
    ironing: ['M3 18h18', 'M3 18l2.5-7H14a7 7 0 0 1 7 7', 'M9 11V8a2 2 0 0 1 2-2h7'],
    // Calendar.
    wearLog: [
      'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
      'M16 2v4',
      'M8 2v4',
      'M3 10h18',
    ],
    // Repeat arrows.
    recurring: ['M17 1l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 23l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3'],
    // Door with an arrow going out.
    logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
    // Three lines (menu button on phones).
    menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  };

  const NAV = [
    { label: 'Closet', href: 'items.html', icon: 'closet' },
    // "also": other pages that count as this entry (the link is marked current there too).
    { label: 'Outfits', href: 'outfits.html', icon: 'outfits', also: ['outfit-builder.html', 'outfit-suggestions.html'] },
    { label: 'Laundry', href: 'laundry.html', icon: 'laundry' },
    { label: 'Ironing', href: 'ironing.html', icon: 'ironing' },
    { label: 'Wear log', href: 'wear-log.html', icon: 'wearLog' },
    { label: 'Recurring tasks', href: 'recurring.html', icon: 'recurring' },
  ];

  const THEME_KEY = 'closet.theme';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ---------- Theme ----------
  // Storage can be blocked, so reads and writes never throw.
  function readTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
      return 'light';
    }
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      /* the choice just will not be remembered */
    }
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  // Runs while the <head> is parsed, before first paint, so there is no flash of the wrong theme.
  document.documentElement.setAttribute('data-theme', readTheme());

  // ---------- Small DOM helpers ----------
  function svg(paths, size) {
    const el = document.createElementNS(SVG_NS, 'svg');
    el.setAttribute('viewBox', '0 0 24 24');
    el.setAttribute('width', String(size || 18));
    el.setAttribute('height', String(size || 18));
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', 'currentColor');
    el.setAttribute('stroke-width', '2');
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const node = document.createElementNS(SVG_NS, d.startsWith('circle:') ? 'circle' : 'path');
      if (d.startsWith('circle:')) {
        const [cx, cy, r] = d.slice(7).split(',');
        node.setAttribute('cx', cx);
        node.setAttribute('cy', cy);
        node.setAttribute('r', r);
      } else {
        node.setAttribute('d', d);
      }
      el.appendChild(node);
    }
    return el;
  }

  const SUN = [
    'circle:12,12,4',
    'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4',
    'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4',
  ];
  const MOON = ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'];

  // ---------- Status helper (shared by every page that shows an item status) ----------
  // The backend sends lowercase values (clean, in_laundry, ...); the spec writes them uppercase.
  // Both spellings work. An item in a laundry load (in_laundry, washing or drying) is shown as
  // "Washing" everywhere, the same word as the Closet filter chip. The Laundry page shows the load's
  // own stage (Pending, Washing, Drying, Done) in its stage tracker. Only the label changes here;
  // the stored values and the API stay as they are.
  const STATUS = {
    CLEAN: { key: 'clean', label: 'Clean' },
    DIRTY: { key: 'dirty', label: 'Dirty' },
    IN_LAUNDRY: { key: 'laundry', label: 'Washing' },
    WASHING: { key: 'laundry', label: 'Washing' },
    DRYING: { key: 'laundry', label: 'Washing' },
    IRONING: { key: 'ironing', label: 'Ironing' },
  };

  function statusInfo(status) {
    const normalised = String(status == null ? '' : status).trim().toUpperCase().replace(/[\s-]+/g, '_');
    return STATUS[normalised] || { key: 'unknown', label: String(status || 'Unknown') };
  }

  function statusChip(status) {
    const info = statusInfo(status);
    const chip = document.createElement('span');
    chip.className = 'status-chip status-' + info.key;
    chip.textContent = info.label;
    return chip;
  }

  // ---------- Toasts ----------
  function toastRegion() {
    let region = document.querySelector('.toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'toast-region';
      document.body.appendChild(region);
    }
    return region;
  }

  // type: 'error' | 'success' | anything else for a neutral toast.
  function toast(message, type) {
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast-' + type : '');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = message;
    toastRegion().appendChild(el);
    setTimeout(() => el.remove(), type === 'error' ? 6000 : 3500);
    return el;
  }

  // ---------- Sidebar ----------
  function currentPage() {
    return location.pathname.split('/').pop() || 'index.html';
  }

  function buildToggle() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';

    function render() {
      const dark = currentTheme() === 'dark';
      button.replaceChildren(svg(dark ? SUN : MOON), document.createTextNode(dark ? 'Light mode' : 'Dark mode'));
      // The label names the action ('Light mode' / 'Dark mode') and changes with each press, so it is not
      // also a pressed-state toggle: that would read as 'Light mode, pressed' and mean the opposite.
    }

    button.addEventListener('click', () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      saveTheme(next);
      render();
    });
    render();
    return button;
  }

  function buildSidebar() {
    const aside = document.createElement('aside');
    aside.className = 'sidebar';

    const brand = document.createElement('a');
    brand.className = 'brand';
    brand.href = NAV[0].href;
    brand.append(svg(ICONS.brand, 24), document.createTextNode('Dolaby'));

    const nav = document.createElement('nav');
    nav.className = 'nav';
    nav.setAttribute('aria-label', 'Pages');
    const here = currentPage();
    for (const entry of NAV) {
      const link = document.createElement('a');
      link.href = entry.href;
      const label = document.createElement('span');
      label.textContent = entry.label;
      link.append(svg(ICONS[entry.icon]), label);
      if (entry.href === here || (entry.also || []).includes(here)) link.setAttribute('aria-current', 'page');
      nav.appendChild(link);
    }

    const footer = document.createElement('div');
    footer.className = 'sidebar-footer';
    footer.appendChild(buildToggle());
    const logout = document.createElement('button');
    logout.type = 'button';
    logout.className = 'logout';
    logout.append(svg(ICONS.logout), document.createTextNode('Log out'));
    logout.addEventListener('click', () => {
      if (window.Auth && window.Auth.logout) window.Auth.logout();
    });
    footer.appendChild(logout);

    aside.append(brand, nav, footer);
    return aside;
  }

  // ---------- Profile (top right of every logged-in page) ----------
  // A round button with the user's initial. Screen readers hear "Account: <name>" ("My account" when
  // there is no name). The name is user data, so it only goes in through textContent / attributes,
  // never HTML. profile.js adds the account pop-up it opens.
  function initialOf(user) {
    const source = String(user.name || '').trim() || String(user.email || '').trim();
    const first = Array.from(source)[0];
    return first ? first.toUpperCase() : '?';
  }

  function buildProfile(user) {
    const displayName = String(user.name || '').trim();
    const wrap = document.createElement('div');
    wrap.className = 'profile';

    const avatar = document.createElement('button');
    avatar.type = 'button';
    avatar.className = 'profile-avatar profile-button';
    avatar.textContent = initialOf(user);
    avatar.setAttribute('aria-haspopup', 'dialog');
    avatar.setAttribute('aria-expanded', 'false');
    avatar.setAttribute('aria-label', displayName ? 'Account: ' + displayName : 'My account');

    wrap.appendChild(avatar);
    return wrap;
  }

  // ---------- Phone menu (720px wide or less) ----------
  // The sidebar becomes a drawer behind a menu button. It closes on Escape, a click outside it, or a
  // link click. Focus goes into the drawer when it opens, stays in it (Tab wraps), and goes back to
  // the button when it closes.
  const PHONE = '(max-width: 720px)';

  function buildMenuButton(aside, backdrop) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-button';
    button.setAttribute('aria-controls', 'sidebar');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Open menu');
    button.appendChild(svg(ICONS.menu, 20));

    const isOpen = () => aside.classList.contains('is-open');
    function setOpen(open, returnFocus) {
      aside.classList.toggle('is-open', open);
      backdrop.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) {
        const first = aside.querySelector('.nav a');
        if (first) first.focus();
      } else if (returnFocus) {
        button.focus();
      }
    }

    button.addEventListener('click', () => setOpen(!isOpen(), true));
    backdrop.addEventListener('click', () => setOpen(false, true));
    document.addEventListener('keydown', (event) => {
      if (!isOpen()) return;
      if (event.key === 'Escape') {
        setOpen(false, true);
        return;
      }
      // Focus trap: Tab and Shift+Tab wrap around inside the open drawer.
      if (event.key === 'Tab') {
        const focusable = Array.from(aside.querySelectorAll('a[href], button:not([disabled])'));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const inside = aside.contains(document.activeElement);
        if (event.shiftKey && (document.activeElement === first || !inside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
          event.preventDefault();
          first.focus();
        }
      }
    });
    document.addEventListener('click', (event) => {
      if (isOpen() && !aside.contains(event.target) && !button.contains(event.target)) setOpen(false, true);
    });
    aside.addEventListener('click', (event) => {
      if (isOpen() && event.target.closest('a')) setOpen(false, false);
    });
    // Leaving phone width closes the drawer, so it is never left open behind the desktop layout.
    if (window.matchMedia) {
      const query = window.matchMedia(PHONE);
      const onChange = () => {
        if (!query.matches && isOpen()) setOpen(false, false);
      };
      if (query.addEventListener) query.addEventListener('change', onChange);
    }
    return button;
  }

  function mountShell() {
    // auth.js adds its own fixed "email + Log out" bar. The sidebar replaces it, so drop it.
    for (const child of Array.from(document.body.children)) {
      if (child.tagName === 'DIV' && /position:\s*fixed/.test(child.getAttribute('style') || '')) {
        child.remove();
      }
    }

    const main = document.querySelector('main.main');
    if (!main || document.querySelector('.app')) return;
    const app = document.createElement('div');
    app.className = 'app';
    main.before(app);
    const aside = buildSidebar();
    aside.id = 'sidebar';
    const backdrop = document.createElement('div');
    backdrop.className = 'drawer-backdrop';
    backdrop.hidden = true;
    app.append(aside, backdrop, main);

    // One top bar holds the menu button (phones only) and the profile button. On wider screens it
    // sits in the top right corner of the page; on phones it is a row above the page heading.
    const topbar = document.createElement('div');
    topbar.className = 'topbar';
    topbar.appendChild(buildMenuButton(aside, backdrop));
    const user = window.Auth && window.Auth.getUser ? window.Auth.getUser() : null;
    if (user) topbar.appendChild(buildProfile(user));
    main.prepend(topbar);
  }

  window.Shell = { NAV, statusInfo, statusChip, toast, currentTheme, initialOf };

  // auth.js registers its DOMContentLoaded handler first (it is loaded first), so its bar
  // already exists when this runs.
  document.addEventListener('DOMContentLoaded', mountShell);
})();
