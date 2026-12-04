import fs from 'fs';
import path from 'path';
import vm from 'vm';

// The shared sidebar and the phone menu (frontend/shell.js, theme.css).
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

// Runs shell.js in a sandbox (no DOM is needed to load it) and returns window.Shell.
function loadShell() {
  const sandbox: Record<string, any> = {
    document: { documentElement: { setAttribute() {}, getAttribute() { return 'light'; } }, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { pathname: '/items.html' },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('shell.js'), sandbox);
  return sandbox.Shell;
}

describe('Shell.initialOf', () => {
  const Shell = loadShell();

  it.each([
    [{ name: ' sara ', email: 'x@example.com' }, 'S'],
    [{ name: '', email: 'omar@example.com' }, 'O'],
    [{ email: 'omar@example.com' }, 'O'],
    [{}, '?'],
  ])('gives the first letter of %j: "%s"', (user, letter) => {
    expect(Shell.initialOf(user)).toBe(letter);
  });
});

describe('sidebar', () => {
  const shell = read('shell.js');
  const theme = read('theme.css');
  const Shell = loadShell();
  const icons = shell.slice(shell.indexOf('const ICONS = {'), shell.indexOf('const NAV = ['));

  it('gives every nav entry an icon that exists, drawn at 18px with the shared svg() helper, hidden from screen readers', () => {
    expect(Shell.NAV).toHaveLength(6);
    for (const entry of Shell.NAV) {
      expect(typeof entry.icon).toBe('string');
      expect(icons).toMatch(new RegExp('\\n    ' + entry.icon + ': \\['));
    }
    expect(shell).toMatch(/link\.append\(svg\(ICONS\[entry\.icon\]\), label\)/);
    expect(shell).toMatch(/el\.setAttribute\('aria-hidden', 'true'\)/);
    expect(shell).toMatch(/el\.setAttribute\('width', String\(size \|\| 18\)\)/);
  });

  it('marks the current page with aria-current, and styles it with a 3px accent bar and weight 600', () => {
    expect(shell).toMatch(/if \(entry\.href === here \|\| \(entry\.also \|\| \[\]\)\.includes\(here\)\) link\.setAttribute\('aria-current', 'page'\)/);
    // The old builder and suggestions pages forward to outfits.html and still count as "Outfits".
    expect(Shell.NAV.find((e: any) => e.label === 'Outfits').href).toBe('outfits.html');
    expect(Shell.NAV.find((e: any) => e.label === 'Outfits').also).toEqual(['outfit-builder.html', 'outfit-suggestions.html']);
    expect(fs.existsSync(path.join(frontendDir, 'outfits.html'))).toBe(true);
    const active = theme.slice(theme.indexOf('.nav a[aria-current="page"] {'), theme.indexOf('}', theme.indexOf('.nav a[aria-current="page"] {')));
    expect(active).toContain('font-weight: 600');
    expect(active).toContain('box-shadow: inset 3px 0 0 var(--accent)');
  });

  it('gives Log out its own quieter treatment: an icon, a danger color, no fill, set apart from the theme toggle', () => {
    expect(shell).toMatch(/logout\.className = 'logout';\s*logout\.append\(svg\(ICONS\.logout\), document\.createTextNode\('Log out'\)\)/);
    const logout = theme.slice(theme.indexOf('.logout {\r\n  position: relative;'.replace(/\r\n/g, theme.includes('\r\n') ? '\r\n' : '\n')));
    expect(logout).toMatch(/border-color: transparent;[\s\S]*color: var\(--danger\);/);
    expect(theme).toMatch(/:root \{[\s\S]*--danger: #[0-9a-f]{6};/);
    expect(theme).toMatch(/\[data-theme="dark"\] \{[\s\S]*--danger: #[0-9a-f]{6};/);
    expect(theme).toMatch(/\.sidebar-footer \{ display: flex; flex-direction: column; gap: 12px; \}/);
    expect(theme).toMatch(/\.logout::before \{[^}]*background: var\(--border\)/);
  });

  it('makes nav rows, the theme toggle and Log out the same height, and gives them a visible focus ring', () => {
    const nav = theme.slice(theme.indexOf('.nav a {'), theme.indexOf('}', theme.indexOf('.nav a {')));
    const buttons = theme.slice(theme.indexOf('.theme-toggle,\r\n.logout {'.replace(/\r\n/g, theme.includes('\r\n') ? '\r\n' : '\n')));
    expect(nav).toMatch(/min-height: 46px;[\s\S]*padding: 8px 12px/);
    expect(buttons.slice(0, buttons.indexOf('}'))).toMatch(/min-height: 46px;[\s\S]*padding: 8px 12px/);
    expect(theme).toMatch(/\.nav a:focus-visible,\s*\.theme-toggle:focus-visible,\s*\.logout:focus-visible,\s*\.menu-button:focus-visible \{\s*outline: 2px solid var\(--accent\);\s*outline-offset: 2px;/);
  });
});

describe('item status wording', () => {
  const Shell = loadShell();

  it('uses one word per item status everywhere: Clean, Dirty, Washing, Ironing', () => {
    expect(Shell.statusInfo('clean').label).toBe('Clean');
    expect(Shell.statusInfo('dirty').label).toBe('Dirty');
    expect(Shell.statusInfo('ironing').label).toBe('Ironing');
    // Washing and drying are load stages; the item shows "Washing" (in_laundry too), like the filter chip.
    for (const s of ['in_laundry', 'washing', 'drying', 'WASHING', 'In Laundry']) {
      expect(Shell.statusInfo(s)).toEqual({ key: 'laundry', label: 'Washing' });
    }
  });

  it('keeps the load stage (Pending, Washing, Drying, Done) on the Laundry page tracker', () => {
    expect(read('laundry.js')).toContain('card.append(head, renderTracker(loadItem.stage));');
    expect(read('laundry-logic.js')).toMatch(/\{ key: 'washing', label: 'Washing' \},\s*\{ key: 'drying', label: 'Drying' \}/);
  });

  it('matches the Closet filter chip wording', () => {
    expect(read('items.html')).toContain('data-status="in_laundry">Washing</button>');
  });
});

describe('phone menu', () => {
  const shell = read('shell.js');
  const theme = read('theme.css');
  const menu = shell.slice(shell.indexOf('function buildMenuButton('), shell.indexOf('function mountShell()'));
  const phone = theme.slice(theme.indexOf('/* Phones and narrow windows (720px or less)'), theme.indexOf('.main > h1:first-of-type { padding-right: 0; }'));

  it('is a button that controls the sidebar, with aria-expanded and an Open/Close menu label', () => {
    expect(menu).toContain("button.setAttribute('aria-controls', 'sidebar')");
    expect(menu).toContain("button.setAttribute('aria-expanded', 'false')");
    expect(menu).toContain("button.setAttribute('aria-expanded', String(open))");
    expect(menu).toContain("button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')");
    expect(shell).toMatch(/aside\.id = 'sidebar';/);
  });

  it('closes on Escape, a click outside and a link click; focus goes into the drawer and back to the button', () => {
    expect(menu).toMatch(/if \(!isOpen\(\)\) return;\s*if \(event\.key === 'Escape'\) \{\s*setOpen\(false, true\);/);
    expect(menu).toMatch(/!aside\.contains\(event\.target\) && !button\.contains\(event\.target\)\) setOpen\(false, true\)/);
    expect(menu).toMatch(/event\.target\.closest\('a'\)\) setOpen\(false, false\)/);
    expect(menu).toMatch(/const first = aside\.querySelector\('\.nav a'\);\s*if \(first\) first\.focus\(\);/);
    expect(menu).toMatch(/else if \(returnFocus\) \{\s*button\.focus\(\);/);
  });

  it('keeps focus inside the open drawer: Tab and Shift+Tab wrap around', () => {
    expect(menu).toMatch(/if \(event\.key === 'Tab'\) \{/);
    expect(menu).toMatch(/aside\.querySelectorAll\('a\[href\], button:not\(\[disabled\]\)'\)/);
    expect(menu).toMatch(/if \(event\.shiftKey && \(document\.activeElement === first \|\| !inside\)\) \{\s*event\.preventDefault\(\);\s*last\.focus\(\);/);
    expect(menu).toMatch(/else if \(!event\.shiftKey && \(document\.activeElement === last \|\| !inside\)\) \{\s*event\.preventDefault\(\);\s*first\.focus\(\);/);
  });

  it('uses the drawer up to 720px, the same width where the page padding and profile inset change', () => {
    expect(shell).toContain("const PHONE = '(max-width: 720px)';");
    expect(theme).toMatch(/Phones and narrow windows \(720px or less\)[\s\S]*?@media \(max-width: 720px\) \{\s*\.sidebar \{/);
    expect(theme).not.toMatch(/\.sidebar \{[^}]*position: static;/);
    expect(theme).toMatch(/@media \(max-width: 720px\) \{\s*\.topbar \{ right: 16px; \}/);
  });

  it('shows the menu button only on phones, where the sidebar is an off-screen drawer that leaves the page full width', () => {
    expect(theme).toMatch(/\.menu-button \{\s*display: none;/);
    expect(phone).toMatch(/\.sidebar \{[^}]*position: fixed;[^}]*transform: translateX\(-100%\);[^}]*visibility: hidden;/);
    expect(phone).toMatch(/\.sidebar\.is-open \{[^}]*transform: none;[^}]*visibility: visible;/);
    expect(phone).toContain('.menu-button { display: inline-flex; }');
  });
});
