import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the Login page (frontend/login.html, login-logic.js, login.js, login.css).
// login-logic.js holds the page's pure rules (form checks, request body, error messages, where to
// go next), so it runs here in a plain sandbox. login.js only wires those rules to the DOM and API.
// Story IDs (US-A1 ...) are listed in docs/traceability-ironing-accounts.md.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function loadLogic() {
  const sandbox: Record<string, any> = { URLSearchParams };
  sandbox.window = sandbox;
  vm.runInNewContext(read('login-logic.js'), sandbox);
  return sandbox.LoginLogic;
}

// Objects made inside the sandbox have a different prototype, so compare plain copies.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('login.html', () => {
  let html = '';
  beforeAll(() => {
    html = read('login.html');
  });

  // US-A9: the page uses the shared design, so it follows the light and dark theme.
  it('loads the shared theme, auth client and shell, in that order, in the head', () => {
    const head = html.slice(0, html.indexOf('<body'));
    const theme = head.indexOf('href="theme.css"');
    const auth = head.indexOf('<script src="auth.js"></script>');
    const shell = head.indexOf('<script src="shell.js"></script>');
    expect(theme).toBeGreaterThan(-1);
    expect(auth).toBeGreaterThan(theme);
    expect(shell).toBeGreaterThan(auth);
  });

  // The shell adds the app sidebar to <main class="main">. The login page has no sidebar.
  it('has its own centered area, not the main area the shell wraps with the sidebar', () => {
    expect(html).toContain('<main class="login-main">');
    expect(html).not.toContain('<main class="main">');
  });

  // The design spec: a hanger-icon logo drawn as a plain stroke SVG, no emoji.
  it('shows a hanger logo as an SVG and uses no emoji', () => {
    expect(html).toMatch(/<svg[^>]*class="brand-mark"/);
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  // The design spec: on the login page the theme toggle sits top-right, near the logo.
  it('puts the theme toggle in the top bar next to the logo, before the card', () => {
    const bar = html.indexOf('class="login-top"');
    const brand = html.indexOf('class="login-brand"');
    const toggle = html.indexOf('id="themeToggle"');
    const card = html.indexOf('<main');
    expect(bar).toBeGreaterThan(-1);
    expect(brand).toBeGreaterThan(bar);
    expect(toggle).toBeGreaterThan(brand);
    expect(toggle).toBeLessThan(card);
  });

  // US-A1, US-A2: one card with Log in and Create account, an email and a password.
  it('has the tabs, the form fields and the submit button', () => {
    for (const id of ['loginTab', 'registerTab', 'authForm', 'name', 'email', 'password', 'submitButton']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toMatch(/<input[^>]*id="email"[^>]*type="email"|<input[^>]*type="email"[^>]*id="email"/);
    expect(html).toMatch(/<input[^>]*id="password"[^>]*type="password"|<input[^>]*type="password"[^>]*id="password"/);
  });

  // US-A3, US-A4: each field and the form have a place for their own clear message.
  it('has a place for field messages and for the form message', () => {
    for (const id of ['emailError', 'passwordError', 'formMessage']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  // US-A5: someone who is already logged in can continue or log out from this page.
  it('has a signed-in box with a continue link and a log out button', () => {
    for (const id of ['signedIn', 'signedInEmail', 'continueLink', 'logoutButton']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('loads the page logic before the page script', () => {
    expect(html.indexOf('login-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('login-logic.js')).toBeLessThan(html.indexOf('login.js"'));
  });
});

describe('design tokens', () => {
  // The design spec: never hardcode a color, always use a var(--token).
  const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/;
  it.each(['login.html', 'login.js', 'login-logic.js', 'login.css'])('%s has no hardcoded hex color', (file) => {
    expect(read(file)).not.toMatch(HEX_COLOR);
  });

  it('login.css only animates transform, opacity and colors', () => {
    expect(read('login.css')).not.toMatch(/transition:[^;]*\b(width|height|top|left|margin|padding)\b/);
  });

  // The signed-in box and the name field use [hidden]; a display rule must not undo it.
  it('login.css keeps hidden elements hidden', () => {
    expect(read('login.css')).toMatch(/\[hidden\]\s*\{\s*display:\s*none/);
  });

  // The page shows text that comes from the server, so it never injects HTML.
  it('login.js never uses innerHTML', () => {
    expect(read('login.js')).not.toMatch(/innerHTML/);
  });
});

describe('LoginLogic.modeText', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-A1: creating an account asks for an optional name and tells the password rule.
  it('register mode names the button, shows the name field and the password hint', () => {
    const text = plain(logic.modeText('register'));
    expect(text.submit).toBe('Create account');
    expect(text.showName).toBe(true);
    expect(text.showHint).toBe(true);
    expect(text.autocomplete).toBe('new-password');
  });

  // US-A2: logging in is just an email and a password.
  it('login mode names the button and hides the name field and the hint', () => {
    const text = plain(logic.modeText('login'));
    expect(text.submit).toBe('Log in');
    expect(text.showName).toBe(false);
    expect(text.showHint).toBe(false);
    expect(text.autocomplete).toBe('current-password');
  });
});

describe('LoginLogic.validate', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-A4: mistakes are caught before anything is sent, next to the field that needs fixing.
  it('asks for both fields when they are empty', () => {
    expect(plain(logic.validate('login', { email: '', password: '' }))).toEqual({
      email: 'Enter your email.',
      password: 'Enter your password.',
    });
  });

  it('asks for a real email address', () => {
    expect(plain(logic.validate('login', { email: 'nope', password: 'x' }))).toEqual({
      email: 'Enter a valid email, like name@example.com.',
    });
  });

  it('ignores spaces around the email', () => {
    expect(plain(logic.validate('login', { email: '  sara@example.com ', password: 'x' }))).toEqual({});
  });

  // US-A1: the 8 character rule is for new passwords only. The server judges a login.
  it('asks for at least 8 characters when creating an account', () => {
    expect(plain(logic.validate('register', { email: 'sara@example.com', password: 'short' }))).toEqual({
      password: 'Use at least 8 characters.',
    });
  });

  it('does not apply the 8 character rule when logging in', () => {
    expect(plain(logic.validate('login', { email: 'sara@example.com', password: 'short' }))).toEqual({});
  });

  it('accepts a good new account', () => {
    expect(plain(logic.validate('register', { email: 'sara@example.com', password: 'secret123' }))).toEqual({});
  });
});

describe('LoginLogic.buildRequest', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-A2: login posts the email and password to /auth/login.
  it('builds the login request from the email and password', () => {
    expect(
      plain(logic.buildRequest('login', { name: '', email: ' sara@example.com ', password: 'secret123' }))
    ).toEqual({ path: '/auth/login', body: { email: 'sara@example.com', password: 'secret123' } });
  });

  // US-A1: registering posts to /auth/register and sends the name only when one was typed.
  it('builds the register request and leaves the name out when it is empty', () => {
    expect(
      plain(logic.buildRequest('register', { name: '  ', email: 'sara@example.com', password: 'secret123' }))
    ).toEqual({ path: '/auth/register', body: { email: 'sara@example.com', password: 'secret123' } });
  });

  it('sends a typed name, trimmed', () => {
    expect(
      plain(logic.buildRequest('register', { name: ' Sara ', email: 'sara@example.com', password: 'secret123' }))
    ).toEqual({ path: '/auth/register', body: { name: 'Sara', email: 'sara@example.com', password: 'secret123' } });
  });

  // The password is sent exactly as typed: spaces can be part of it.
  it('never changes the password', () => {
    expect(plain(logic.buildRequest('login', { name: '', email: 'a@b.co', password: '  pass word  ' })).body.password).toBe(
      '  pass word  '
    );
  });
});

describe('LoginLogic.describeError', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-A3: a wrong password gets one clear message. It never says which part was wrong, so it
  // cannot be used to find out which emails have an account.
  it('401 says the email or password is wrong, whatever the server wrote', () => {
    expect(logic.describeError(401, 'Invalid email or password', 'login')).toBe(
      'Wrong email or password. Please try again.'
    );
    expect(logic.describeError(401, '', 'login')).toBe('Wrong email or password. Please try again.');
  });

  // US-A4: registering with an email that already has an account.
  it('409 says the email already has an account and suggests logging in', () => {
    expect(logic.describeError(409, 'Email is already registered', 'register')).toMatch(
      /already exists.*log in/i
    );
  });

  // US-A4: 400 keeps the server sentence (invalid email, short password), ending with a full stop.
  it('400 keeps the server sentence', () => {
    expect(logic.describeError(400, 'A valid email is required', 'register')).toBe('A valid email is required.');
    expect(logic.describeError(400, 'Password must be at least 8 characters', 'register')).toBe(
      'Password must be at least 8 characters.'
    );
  });

  it('400 without a server sentence asks to check the email and password', () => {
    expect(logic.describeError(400, '', 'login')).toMatch(/check your email and password/i);
  });

  it('404 says the sign-in service could not be found', () => {
    expect(logic.describeError(404, '', 'login')).toMatch(/could not be found/i);
  });

  it('a server error mentions the status code', () => {
    expect(logic.describeError(500, '', 'login')).toMatch(/error 500/i);
  });

  it('no status at all means the server could not be reached', () => {
    expect(logic.describeError(0, '', 'login')).toMatch(/could not reach the server/i);
  });
});

describe('LoginLogic.nextPage', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-A6: after logging in, the person goes back to the page they wanted.
  it('goes to the page named in ?next=', () => {
    expect(logic.nextPage('?next=wear-log.html')).toBe('wear-log.html');
    expect(logic.nextPage('?next=ironing.html')).toBe('ironing.html');
  });

  it('goes to the closet when there is no ?next=', () => {
    expect(logic.nextPage('')).toBe('items.html');
  });

  // Only a page of this site is allowed: a link to another site would be a phishing redirect.
  it.each([
    ['another site', '?next=https%3A%2F%2Fevil.example%2Fx.html'],
    ['a protocol-relative link', '?next=%2F%2Fevil.example'],
    ['a path that climbs out', '?next=..%2Fsecret.html'],
    ['a script', '?next=javascript%3Aalert(1)'],
    ['the login page itself', '?next=login.html'],
  ])('ignores %s and goes to the closet', (_name, search) => {
    expect(logic.nextPage(search)).toBe('items.html');
  });
});
