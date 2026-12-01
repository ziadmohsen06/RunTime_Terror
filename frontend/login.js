// Login page: wires the form to the API. The rules (checks, request bodies, messages, where to go
// next) live in login-logic.js, which has its own unit tests. Logging in and creating an account
// need no token yet, so this page uses plain fetch; every other page uses authFetch.
(function () {
  const logic = window.LoginLogic;

  // Already logged in: there is nothing to do here, so go straight to the page that was asked for.
  // (An expired token is dealt with by that page: its first request gets a 401 and comes back here logged out.)
  const alreadyAt = logic.redirectIfLoggedIn(Boolean(window.Auth && Auth.getToken()), location.search);
  if (alreadyAt) {
    location.replace(alreadyAt);
    return;
  }
  const THEME_KEY = 'closet.theme';
  const byId = (id) => document.getElementById(id);

  const form = byId('authForm');
  const nameInput = byId('name');
  const emailInput = byId('email');
  const passwordInput = byId('password');
  const submitButton = byId('submitButton');
  const formMessage = byId('formMessage');
  const fields = [
    { input: emailInput, error: byId('emailError'), key: 'email' },
    { input: passwordInput, error: byId('passwordError'), key: 'password' },
  ];
  const tabs = { login: byId('loginTab'), register: byId('registerTab') };

  let mode = 'login';
  let busy = false;

  // ---------- Messages ----------
  function showFieldProblems(problems) {
    for (const field of fields) {
      const text = problems[field.key] || '';
      field.error.textContent = text;
      field.error.hidden = !text;
      field.input.setAttribute('aria-invalid', String(Boolean(text)));
    }
  }

  function showFormMessage(text, type) {
    formMessage.textContent = text;
    formMessage.className = 'notice notice-' + (type || 'error');
    formMessage.hidden = !text;
  }

  function clearMessages() {
    showFieldProblems({});
    showFormMessage('');
  }

  // ---------- Mode: Log in or Create account ----------
  function applyMode(next) {
    mode = next;
    const text = logic.modeText(mode);
    for (const [name, tab] of Object.entries(tabs)) {
      tab.setAttribute('aria-selected', String(name === mode));
      tab.classList.toggle('is-active', name === mode);
    }
    byId('heading').textContent = text.heading;
    byId('lead').textContent = text.lead;
    submitButton.textContent = text.submit;
    passwordInput.autocomplete = text.autocomplete;
    byId('nameField').hidden = !text.showName;
    byId('passwordHint').hidden = !text.showHint;
    clearMessages();
  }

  function setBusy(flag) {
    busy = flag;
    submitButton.disabled = flag;
    submitButton.textContent = flag ? 'Please wait...' : logic.modeText(mode).submit;
  }

  // ---------- Talking to the API ----------
  function failure(status, serverMessage) {
    const error = new Error(serverMessage || 'Request failed');
    error.status = status;
    error.serverMessage = serverMessage || '';
    return error;
  }

  async function post(requestMode, values) {
    const request = logic.buildRequest(requestMode, values);
    let response;
    try {
      response = await fetch(request.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      });
    } catch (networkError) {
      throw failure(0, '');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw failure(response.status, data.error && data.error.message);
    return data;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;

    clearMessages();
    const values = { name: nameInput.value, email: emailInput.value, password: passwordInput.value };
    const problems = logic.validate(mode, values);
    showFieldProblems(problems);
    if (problems.email || problems.password) {
      (problems.email ? emailInput : passwordInput).focus();
      return;
    }

    setBusy(true);
    let accountCreated = false;
    try {
      if (mode === 'register') {
        await post('register', values);
        accountCreated = true;
      }
      const session = await post('login', values);
      try {
        Auth.saveSession(session.token, session.user);
      } catch (storageError) {
        showFormMessage('Your browser is blocking site data, so we cannot keep you logged in. Allow it for this page and try again.');
        return;
      }
      location.replace(logic.nextPage(location.search));
    } catch (error) {
      if (accountCreated) {
        // The account exists now, so the next step is simply to log in.
        applyMode('login');
        showFormMessage('Your account was created, but we could not log you in. Please log in.', 'success');
      } else {
        showFormMessage(logic.describeError(error.status, error.serverMessage));
      }
    } finally {
      setBusy(false);
    }
  });

  tabs.login.addEventListener('click', () => applyMode('login'));
  tabs.register.addEventListener('click', () => applyMode('register'));

  // ---------- Already logged in: continue or log out ----------
  const user = window.Auth && Auth.getToken() ? Auth.getUser() : null;
  if (user && user.email) {
    byId('signedInEmail').textContent = user.email;
    byId('continueLink').href = logic.nextPage(location.search);
    byId('signedIn').hidden = false;
  }
  byId('logoutButton').addEventListener('click', () => Auth.logout());

  // ---------- Theme toggle (top right). shell.js has already set the saved theme. ----------
  const themeToggle = byId('themeToggle');
  const themeLabel = byId('themeLabel');

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function renderToggle() {
    const dark = currentTheme() === 'dark';
    themeLabel.textContent = dark ? 'Light mode' : 'Dark mode';
    themeToggle.setAttribute('aria-pressed', String(dark));
  }

  themeToggle.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (storageError) {
      /* the choice just will not be remembered */
    }
    renderToggle();
  });

  renderToggle();
  applyMode('login');

  // Sent here by a page that needs a login: say so.
  const authRequired = logic.authRequiredMessage(location.search);
  if (authRequired) showFormMessage(authRequired, 'info');
})();
