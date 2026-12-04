// Login page rules that need no browser: what each mode shows, the form checks, the request
// body, error messages and where to go next. login.js uses these; the unit tests run this file
// on its own. The server is always the authority. These rules only decide what the page shows
// and sends, so a typo is caught early and explained next to the field.
(function () {
  const MIN_PASSWORD_LENGTH = 8;
  // The same shape the server checks, so a typo is caught before a request is sent.
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const DEFAULT_PAGE = 'items.html';

  const MODES = {
    login: {
      heading: 'Welcome back',
      lead: 'Log in to see your closet.',
      submit: 'Log in',
      autocomplete: 'current-password',
      showName: false,
      showHint: false,
    },
    register: {
      heading: 'Create your account',
      lead: 'Make an account to start your closet.',
      submit: 'Create account',
      autocomplete: 'new-password',
      showName: true,
      showHint: true,
    },
  };

  function modeText(mode) {
    return Object.assign({}, MODES[mode === 'register' ? 'register' : 'login']);
  }

  // form = { name, email, password }. Returns { email?, password? }: one sentence per field that
  // needs fixing, or {} when the form can be sent. The 8 character rule is for new passwords only,
  // because the server decides whether an existing password is right.
  function validate(mode, form) {
    const problems = {};
    const email = String(form.email || '').trim();
    const password = String(form.password || '');

    if (!email) {
      problems.email = 'Enter your email.';
    } else if (!EMAIL_PATTERN.test(email)) {
      problems.email = 'Enter a valid email, like name@example.com.';
    }

    if (!password) {
      problems.password = 'Enter your password.';
    } else if (mode === 'register' && password.length < MIN_PASSWORD_LENGTH) {
      problems.password = 'Use at least ' + MIN_PASSWORD_LENGTH + ' characters.';
    }
    return problems;
  }

  // The email and name lose their outer spaces. The password is sent exactly as typed, because
  // spaces can be part of it. The name is left out when it is empty.
  function buildRequest(mode, form) {
    const body = { email: String(form.email || '').trim(), password: String(form.password || '') };
    if (mode !== 'register') return { path: '/auth/login', body };

    const name = String(form.name || '').trim();
    return { path: '/auth/register', body: name ? Object.assign({ name }, body) : body };
  }

  function sentence(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
  }

  // The API answers { error: { message } }. People never see that JSON: every status becomes a
  // plain sentence. A wrong password and an unknown email get the same sentence on purpose, so
  // the page cannot be used to find out which emails have an account.
  function describeError(status, serverMessage) {
    if (!status) return 'Could not reach the server. Check your connection and try again.';
    switch (status) {
      case 400:
        return sentence(serverMessage) || 'Please check your email and password, then try again.';
      case 401:
        return 'Wrong email or password. Please try again.';
      case 404:
        return 'The sign-in service could not be found. Please try again later.';
      case 409:
        return 'An account with this email already exists. Please log in instead.';
      default:
        return 'Something went wrong on the server (error ' + status + '). Please try again.';
    }
  }

  // After logging in the person goes back to the page they wanted (?next=page.html). Only a page of
  // this site is allowed, so a link to another site cannot use the login page as a redirect.
  function requestedPage(search) {
    const next = new URLSearchParams(search || '').get('next') || '';
    const isSitePage = /^[a-z0-9-]+\.html$/i.test(next) && next.toLowerCase() !== 'login.html';
    return isSitePage ? next : '';
  }

  function nextPage(search) {
    return requestedPage(search) || DEFAULT_PAGE;
  }

  // The names people know the pages by (the sidebar labels).
  const PAGE_NAMES = {
    'items.html': 'Closet',
    'outfits.html': 'Outfits',
    'outfit-builder.html': 'Outfits',
    'outfit-suggestions.html': 'Outfit suggestions',
    'laundry.html': 'Laundry',
    'ironing.html': 'Ironing',
    'wear-log.html': 'Wear log',
    'recurring.html': 'Recurring tasks',
    'index.html': 'Home',
  };

  // Shown when someone was sent here because the page they asked for needs a login, or because
  // their session ran out while they were using a page (?reason=expired, set by auth.js on a 401).
  const EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';
  function authRequiredMessage(search) {
    if (new URLSearchParams(search || '').get('reason') === 'expired') return EXPIRED_MESSAGE;
    const page = requestedPage(search);
    if (!page) return '';
    const name = PAGE_NAMES[page.toLowerCase()] || 'that page';
    return 'Authentication required. Please log in to open ' + name + '.';
  }

  // Someone who is already logged in has no use for the login page: returns the page to open
  // instead, or null when the login page should be shown.
  function redirectIfLoggedIn(hasToken, search) {
    return hasToken ? nextPage(search) : null;
  }

  window.LoginLogic = {
    MIN_PASSWORD_LENGTH,
    modeText,
    validate,
    buildRequest,
    describeError,
    nextPage,
    authRequiredMessage,
    redirectIfLoggedIn,
  };
})();
