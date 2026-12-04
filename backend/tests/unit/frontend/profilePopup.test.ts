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
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('profile-logic.js'), sandbox);
  return sandbox.ProfileLogic;
}

const form = (changes: object = {}) => ({
  email: 'sara@example.com',
  currentPassword: 'secret123',
  newPassword: '',
  ...changes,
});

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

describe('ProfileLogic.validate', () => {
  const logic = loadLogic();
  const check = (changes: object) => plain(logic.validate(form(changes), 'sara@example.com'));

  it('accepts a new email, a new password, or both', () => {
    expect(check({ email: 'new@example.com' })).toEqual({});
    expect(check({ newPassword: 'brand-new-pass' })).toEqual({});
    expect(check({ email: 'new@example.com', newPassword: 'brand-new-pass' })).toEqual({});
  });

  it('asks for the current password', () => {
    expect(check({ email: 'new@example.com', currentPassword: '' })).toEqual({
      currentPassword: 'Enter your current password.',
    });
  });

  it.each(['', '   ', 'nope', 'a@b'])('asks for a real email instead of "%s"', (email) => {
    expect(check({ email }).email).toBe('Enter a valid email, like name@example.com.');
  });

  it('asks for at least 8 characters in a new password', () => {
    expect(check({ newPassword: 'short' })).toEqual({ newPassword: 'Use at least 8 characters.' });
  });

  it('says so when nothing was changed (a different letter case is not a change)', () => {
    expect(check({})).toEqual({ form: 'Change your email or enter a new password first.' });
    expect(check({ email: ' SARA@example.com ' })).toEqual({ form: 'Change your email or enter a new password first.' });
  });
});

describe('ProfileLogic.buildPatch', () => {
  const logic = loadLogic();
  const build = (changes: object) => plain(logic.buildPatch(form(changes), 'sara@example.com'));

  it('sends only what changed, with the current password', () => {
    expect(build({ email: ' new@example.com ' })).toEqual({ currentPassword: 'secret123', email: 'new@example.com' });
    expect(build({ newPassword: ' spaces stay ' })).toEqual({ currentPassword: 'secret123', newPassword: ' spaces stay ' });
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

  it('is a labelled dialog with a close button, an Edit button and a form with Save and Cancel', () => {
    expect(js).toContain("popup.setAttribute('role', 'dialog');");
    expect(js).toContain("popup.setAttribute('aria-labelledby', title.id);");
    expect(js).toContain("close.setAttribute('aria-label', 'Close');");
    for (const label of ["'Edit'", "'Save'", "'Cancel'", "'Current password'", "'New password (optional)'", "'Email'"]) {
      expect(js).toContain(label);
    }
  });

  it('closes with Escape, a click outside and the close button, and moves focus', () => {
    expect(js).toMatch(/event\.key === 'Escape'/);
    expect(js).toMatch(/document\.addEventListener\('click'/);
    expect(js).toMatch(/close\.addEventListener\('click'/);
    expect(js).toMatch(/trigger\.focus\(\)/);
    expect(js).toContain("trigger.setAttribute('aria-expanded', 'true');");
    expect(js).toContain("trigger.setAttribute('aria-expanded', 'false');");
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

  it('empties both password fields as soon as they are read, and again on close', () => {
    expect(js).toMatch(/function clearPasswords\(\) \{\s*current\.input\.value = '';\s*next\.input\.value = '';\s*\}/);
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
    expect(css).toMatch(/\.profile-popup \{[^}]*position: absolute;/);
    expect(css).toMatch(/\.profile-popup\[hidden\][^{]*\{ display: none; \}|\.profile-popup \[hidden\][^{]*\{ display: none; \}/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(js).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
