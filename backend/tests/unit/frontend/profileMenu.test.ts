import fs from 'fs';
import path from 'path';

// The profile icon in the top right corner of every logged-in page (frontend/shell.js, theme.css).
// For now it is only an icon (a profile page may come later): not a button, not a focus stop, no
// popup. The shell is only mounted on pages with <main class="main">, so the login page never gets it.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

describe('profile icon', () => {
  const shell = read('shell.js');
  const theme = read('theme.css');
  const mount = shell.slice(shell.indexOf('function mountShell()'), shell.indexOf('window.Shell ='));
  const profile = shell.slice(shell.indexOf('function buildProfile(user)'), shell.indexOf('// ---------- Phone menu'));
  const profileCss = theme.slice(theme.indexOf('/* ---------- Profile'), theme.indexOf('/* Shown only when JavaScript is off'));

  it('is built only inside mountShell, after the page is known to have <main class="main">, and only for a signed-in user', () => {
    expect(mount).toMatch(/const main = document\.querySelector\('main\.main'\);\s*if \(!main \|\| document\.querySelector\('\.app'\)\) return;[\s\S]*buildProfile\(/);
    expect(mount).toMatch(/if \(user\) topbar\.appendChild\(buildProfile\(user\)\)/);
    expect(mount).toMatch(/main\.prepend\(topbar\)/);
    expect(shell.match(/buildProfile\(/g)).toHaveLength(2); // its definition and the one call in mountShell
  });

  it('is on every app page and never on the login page', () => {
    const pages = fs.readdirSync(frontendDir).filter((name) => name.endsWith('.html'));
    for (const page of pages) {
      const html = read(page);
      if (page === 'login.html') expect(html).not.toContain('<main class="main">');
      else if (html.includes('shell.js')) expect(html).toContain('<main class="main">');
    }
  });

  it('is not a button and not a focus stop', () => {
    expect(profile).toContain("const avatar = document.createElement('span');");
    expect(profile).not.toMatch(/createElement\('button'\)|createElement\('a'\)/);
    expect(profile).not.toMatch(/tabIndex|tabindex/);
  });

  it('is an image to screen readers, labelled with the name ("My account" without one)', () => {
    expect(profile).toContain("avatar.setAttribute('role', 'img');");
    expect(profile).toContain("avatar.setAttribute('aria-label', displayName ? 'Account: ' + displayName : 'My account');");
    expect(profile).toMatch(/const displayName = String\(user\.name \|\| ''\)\.trim\(\);/);
    expect(profile).toContain('avatar.textContent = initialOf(user);');
  });

  it('has no popup, no click or key handlers, no tooltip and never the email', () => {
    expect(profile).not.toMatch(/addEventListener/);
    expect(profile).not.toMatch(/aria-haspopup|aria-expanded|aria-controls|profileMenu|\.hidden/);
    expect(profile).not.toMatch(/\.title\s*=|'title'/);
    expect(profile).not.toContain('email');
    expect(shell).not.toContain('innerHTML');
    expect(theme).not.toContain('.profile-menu');
    // Only the initial may fall back to the email's first letter.
    expect(shell.slice(shell.indexOf('function initialOf'), shell.indexOf('function buildProfile'))).toContain('user.email');
  });

  it('does not look clickable: default cursor, no hover, press or focus styles', () => {
    expect(profileCss).toMatch(/\.profile-avatar \{[^}]*width: 36px;[^}]*height: 36px;[^}]*border-radius: 50%;[^}]*cursor: default;/);
    expect(profileCss).not.toMatch(/:hover|:active|:focus/);
  });

  it('uses theme colors only, so it follows dark mode', () => {
    expect(profileCss).toContain('background: var(--accent)');
    expect(profileCss).toContain('color: var(--on-accent)');
    expect(profileCss).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('sits in one top bar: top right of .main on wide screens (scrolls away, not sticky or fixed), right end of the phone bar', () => {
    const rule = theme.slice(theme.indexOf('.topbar {'), theme.indexOf('}', theme.indexOf('.topbar {')));
    expect(rule).toMatch(/position: absolute;[\s\S]*top: 16px;[\s\S]*right: 30px/);
    expect(rule).not.toMatch(/sticky|fixed/);
    expect(theme).toMatch(/\.main \{ position: relative; \}/);
    const phone = theme.slice(theme.indexOf('/* Phones and narrow windows (720px or less)'), theme.indexOf('.main > h1:first-of-type { padding-right: 0; }') + 60);
    expect(phone).toMatch(/\.topbar \{[^}]*position: static;[^}]*display: flex;[^}]*justify-content: space-between/);
    expect(phone).toContain('.main > h1:first-of-type { padding-right: 0; }');
  });

  it('keeps the page heading clear of the icon: the first h1 in main pads its right side by at least the icon size', () => {
    const m = /\.main > h1:first-of-type \{ padding-right: calc\((\d+)px \+ (\d+)px\); \}/.exec(theme);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(36);
    expect(Number(m![1]) + Number(m![2])).toBeGreaterThan(36);
    for (const page of ['items.html', 'laundry.html', 'ironing.html', 'wear-log.html', 'recurring.html']) {
      expect(read(page)).toMatch(/<main class="main">\s*<h1>/);
    }
    // The Outfits pages put the heading in a .page-head row, which pads its own right side instead.
    const head = /\.page-head \{[^}]*padding-right: (\d+)px;/.exec(theme);
    expect(head).not.toBeNull();
    expect(Number(head![1])).toBeGreaterThanOrEqual(36);
    for (const page of ['outfits.html', 'outfit-builder.html', 'outfit-suggestions.html']) {
      expect(read(page)).toMatch(/<main class="main">\s*<header class="page-head">\s*<div>\s*<h1>/);
    }
  });
});
