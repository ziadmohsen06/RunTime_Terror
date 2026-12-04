import fs from 'fs';
import path from 'path';
import vm from 'vm';

// The account pop-up behind the profile button (frontend/profile-logic.js, profile.js).
// profile-logic.js holds the pure rules, so it runs here in a plain sandbox; profile.js only wires
// them to the DOM and the API. Story IDs (US-A10 ...) are in docs/traceability-ironing-accounts.md.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function loadLogic() {
  const sandbox: Record<string, any> = { URL }; // browsers have it; a bare sandbox does not
  sandbox.window = sandbox;
  vm.runInNewContext(read('profile-logic.js'), sandbox);
  return sandbox.ProfileLogic;
}

const form = (changes: object = {}) => ({
  name: 'Sara',
  email: 'sara@example.com',
  avatarUrl: '',
  currentPassword: 'secret123',
  newPassword: '',
  ...changes,
});
// What the account held when the form was opened.
const saved = { name: 'Sara', email: 'sara@example.com', avatarUrl: null };

describe('ProfileLogic.accountRows', () => {
  const logic = loadLogic();

  it('shows the email, and the name only when there is one', () => {
    expect(plain(logic.accountRows({ email: 'sara@example.com', name: '' }))).toEqual([
      { label: 'Email', value: 'sara@example.com' },
    ]);
    expect(plain(logic.accountRows({ email: 'sara@example.com', name: ' Sara ' }))).toEqual([
      { label: 'Name', value: 'Sara' },
      { label: 'Email', value: 'sara@example.com' },
    ]);
  });
});

describe('ProfileLogic.safeAvatarUrl', () => {
  const logic = loadLogic();

  it('accepts http and https addresses', () => {
    expect(logic.safeAvatarUrl(' https://x.test/me.png ')).toBe('https://x.test/me.png');
    expect(logic.safeAvatarUrl('http://x.test/me.png')).toBe('http://x.test/me.png');
  });

  it.each([null, undefined, '', 'javascript:alert(1)', 'data:image/png;base64,AA', 'file:///a.png', '//x.test/a.png', 'http:x.test', 'nope', 'https://x.test/' + 'a'.repeat(2048)])(
    'refuses %p',
    (value) => {
      expect(logic.safeAvatarUrl(value)).toBeNull();
    }
  );
});

describe('ProfileLogic.validate', () => {
  const logic = loadLogic();
  const check = (changes: object) => plain(logic.validate(form(changes), saved));

  it('accepts a change to any one of the fields', () => {
    expect(check({ name: 'Sara Ali' })).toEqual({});
    expect(check({ email: 'new@example.com' })).toEqual({});
    expect(check({ avatarUrl: 'https://x.test/me.png' })).toEqual({});
    expect(check({ newPassword: 'brand-new-pass' })).toEqual({});
  });

  it('asks for the current password', () => {
    expect(check({ name: 'New', currentPassword: '' })).toEqual({ currentPassword: 'Enter your current password.' });
  });

  it.each(['', '   ', 'nope', 'a@b'])('asks for a real email instead of "%s"', (email) => {
    expect(check({ email }).email).toBe('Enter a valid email, like name@example.com.');
  });

  it('asks for at least 8 characters in a new password', () => {
    expect(check({ newPassword: 'short' })).toEqual({ newPassword: 'Use at least 8 characters.' });
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'file:///a.png', 'x.test/a.png'])('refuses the picture link "%s"', (avatarUrl) => {
    expect(check({ avatarUrl })).toEqual({ avatarUrl: 'Enter a link that starts with http:// or https://.' });
  });

  it('refuses a picture link over 2048 characters', () => {
    expect(check({ avatarUrl: 'https://x.test/' + 'a'.repeat(2048) })).toEqual({
      avatarUrl: 'The picture link can be at most 2048 characters.',
    });
  });

  it('says so when nothing was changed (spaces and the email letter case are not changes)', () => {
    const nothing = { form: 'Change something first.' };
    expect(check({})).toEqual(nothing);
    expect(check({ email: ' SARA@example.com ', name: ' Sara ', avatarUrl: '  ' })).toEqual(nothing);
  });
});

describe('ProfileLogic.buildPatch', () => {
  const logic = loadLogic();
  const build = (changes: object, current: object = saved) => plain(logic.buildPatch(form(changes), current));

  it('sends only what changed, trimmed, with the current password', () => {
    expect(build({ email: ' new@example.com ' })).toEqual({ currentPassword: 'secret123', email: 'new@example.com' });
    expect(build({ name: ' Sara Ali ', avatarUrl: ' https://x.test/me.png ' })).toEqual({
      currentPassword: 'secret123',
      name: 'Sara Ali',
      avatarUrl: 'https://x.test/me.png',
    });
    expect(build({ newPassword: ' spaces stay ' })).toEqual({ currentPassword: 'secret123', newPassword: ' spaces stay ' });
  });

  it('sends an empty string to remove the name or the picture', () => {
    expect(build({ name: '', avatarUrl: '' }, { ...saved, avatarUrl: 'https://x.test/me.png' })).toEqual({
      currentPassword: 'secret123',
      name: '',
      avatarUrl: '',
    });
  });
});

describe('ProfileLogic.describeError', () => {
  const logic = loadLogic();
  const describeError = (status: number, message = '') => plain(logic.describeError(status, message));

  it('puts each server answer next to the field it is about, as a plain sentence', () => {
    expect(describeError(403, 'Current password is wrong')).toEqual({ field: 'currentPassword', text: 'Current password is wrong.' });
    expect(describeError(409, 'Email is already registered')).toEqual({ field: 'email', text: "That email's already taken." });
    expect(describeError(400, 'A valid email is required')).toEqual({ field: 'email', text: 'A valid email is required.' });
    expect(describeError(400, 'Password must be at least 8 characters')).toEqual({
      field: 'newPassword',
      text: 'Password must be at least 8 characters.',
    });
    expect(describeError(400, 'Enter a link that starts with http:// or https://')).toEqual({
      field: 'avatarUrl',
      text: 'Enter a link that starts with http:// or https://.',
    });
    expect(describeError(400, 'The picture link can be at most 2048 characters').field).toBe('avatarUrl');
    expect(describeError(400, 'Name must be text').field).toBe('name');
    expect(describeError(400, 'Provide something to change').field).toBe('form');
    expect(describeError(400, 'Current password is required')).toEqual({
      field: 'currentPassword',
      text: 'Current password is required.',
    });
  });

  it('puts everything else above the buttons', () => {
    expect(describeError(429).field).toBe('form');
    expect(describeError(429).text).toMatch(/wait 15 minutes/i);
    expect(describeError(0).text).toMatch(/could not reach the server/i);
    expect(describeError(401).text).toMatch(/session has expired/i);
    expect(describeError(500).text).toMatch(/500/);
  });
});

describe('ProfileLogic.successText', () => {
  const logic = loadLogic();

  it('names what was changed', () => {
    expect(logic.successText({ email: 'a@b.co' })).toBe('Your email was updated.');
    expect(logic.successText({ newPassword: 'x' })).toBe('Your password was changed.');
    expect(logic.successText({ email: 'a@b.co', newPassword: 'x' })).toBe('Your email and password were updated.');
    expect(logic.successText({ name: 'A' })).toBe('Your account was updated.');
    expect(logic.successText({ avatarUrl: '', email: 'a@b.co' })).toBe('Your account was updated.');
  });
});

describe('profile pop-up wiring', () => {
  const js = read('profile.js');
  const theme = read('theme.css');

  it('is loaded after shell.js, logic first, on every page that mounts the shell', () => {
    const pages = fs
      .readdirSync(frontendDir)
      .filter((name) => name.endsWith('.html'))
      .filter((name) => read(name).includes('<main class="main">') && read(name).includes('src="shell.js"'));
    expect(pages.length).toBeGreaterThanOrEqual(8);
    for (const page of pages) {
      const head = read(page).slice(0, read(page).indexOf('<body'));
      const shellAt = head.indexOf('<script src="shell.js"></script>');
      const logicAt = head.indexOf('<script src="profile-logic.js"></script>');
      const wiringAt = head.indexOf('<script src="profile.js"></script>');
      expect([page, shellAt > -1 && logicAt > shellAt && wiringAt > logicAt]).toEqual([page, true]);
    }
  });

  it('is a labelled modal dialog with a close button, Edit, Log out and a form with Save and Cancel', () => {
    expect(js).toContain("h('dialog', 'profile-dialog')");
    expect(js).toContain("dialog.setAttribute('role', 'dialog');");
    expect(js).toContain("dialog.setAttribute('aria-modal', 'true');");
    expect(js).toContain("dialog.setAttribute('aria-labelledby', title.id);");
    expect(js).toContain("close.setAttribute('aria-label', 'Close');");
    expect(js).toContain('dialog.showModal();');
    for (const label of ["'Edit'", "'Log out'", "'Save'", "'Cancel'", "'Name'", "'Email'", "'Profile picture link (optional)'", "'Current password'", "'New password (optional)'"]) {
      expect(js).toContain(label);
    }
    expect(js).toContain('window.Auth.logout()');
    expect(js).not.toMatch(/Member since/i);
  });

  it('closes with Escape, the backdrop and the X, keeps focus inside and gives it back to the button', () => {
    expect(js).toMatch(/dialog\.addEventListener\('close'/); // Escape closes a modal dialog on its own
    expect(js).toMatch(/event\.target === dialog/); // a click on the backdrop
    expect(js).toMatch(/close\.addEventListener\('click'/);
    expect(js).toMatch(/event\.key !== 'Tab'/);
    expect(js).toMatch(/trigger\.focus\(\)/);
    expect(js).toContain("trigger.setAttribute('aria-expanded', 'true');");
    expect(js).toContain("trigger.setAttribute('aria-expanded', 'false');");
  });

  it('stops the page behind from scrolling, in the middle of a dimmed screen', () => {
    expect(js).toContain("document.documentElement.classList.add('profile-open');");
    expect(js).toContain("document.documentElement.classList.remove('profile-open');");
    expect(theme).toMatch(/html\.profile-open \{ overflow: hidden; \}/);
    expect(theme).toMatch(/\.profile-dialog \{[^}]*width: min\(480px, 92vw\);/);
    expect(theme).toMatch(/\.profile-dialog::backdrop \{/);
    expect(theme).not.toMatch(/\.profile-popup/);
  });

  it('shows the same picture or first letter on both avatars, and keeps the letter if the picture fails', () => {
    expect(js).toContain('Shell.initialOf(user)');
    expect(js).toContain('L.safeAvatarUrl(user.avatarUrl)');
    expect(js).toMatch(/image\.src = url;/);
    expect(js).toMatch(/image\.naturalWidth === 0/);
    expect(js).toMatch(/paintAvatar\(trigger, user\);\s*paintAvatar\(bigAvatar, user\);/);
    expect(theme).toMatch(/\.profile-avatar-large \{[^}]*width: 88px;[^}]*height: 88px;/);
  });

  it('talks to /auth/me through authFetch, with the password only in the request body', () => {
    expect(js).toContain("authFetch('/auth/me'");
    expect(js).toContain("method: 'PATCH'");
    expect(js).not.toMatch(/(?<![\w.])fetch\(/);
    expect(js).not.toMatch(/localStorage|sessionStorage/);
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(js).not.toMatch(/\/auth\/me[^'"]*\?/);
    expect(js).toContain('event.preventDefault();');
    expect(js).toMatch(/formEl\.method = 'post';/);
    expect(js).not.toMatch(/\.name = /); // unnamed inputs can never end up in a URL
  });

  it('does not let an older answer from the server overwrite a newer save', () => {
    expect(js).toMatch(/if \(asked === version\) remember\(account\);/);
    expect(js).toMatch(/version \+= 1;/);
  });

  it('empties both password fields as soon as they are read, and again on close', () => {
    expect(js).toMatch(
      /function clearPasswords\(\) \{\s*fields\.currentPassword\.input\.value = '';\s*fields\.newPassword\.input\.value = '';\s*\}/
    );
    expect(js.match(/clearPasswords\(\)/g)!.length).toBeGreaterThanOrEqual(3);
  });

  it('disables Save while the request is running, then shows a toast and stores the new email', () => {
    expect(js).toMatch(/save\.disabled = true;/);
    expect(js).toMatch(/save\.disabled = false;/);
    expect(js).toContain('Shell.toast(');
    expect(js).toContain('Auth.saveSession(Auth.getToken(), ');
  });

  it('uses theme colors only', () => {
    const css = theme.slice(theme.indexOf('/* ---------- Profile'), theme.indexOf('/* Shown only when JavaScript is off'));
    expect(css).toMatch(/\.profile-dialog \[hidden\] \{ display: none; \}/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(js).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
