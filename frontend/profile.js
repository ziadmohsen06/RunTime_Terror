// The account pop-up behind the profile button in the top right corner. shell.js builds the
// button; this file adds the pop-up to it on every page that mounts the shell. Load it after
// shell.js and profile-logic.js. Everything shown goes in through textContent.
// Passwords stay in their inputs only until they are read, and are sent only in the request body.
(function () {
  function h(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text) {
    const node = h('button', className, text);
    node.type = 'button';
    return node;
  }

  // A labelled input with its own error sentence underneath.
  function field(id, labelText, type, autocomplete) {
    const wrap = h('div', 'profile-field');
    const label = h('label', null, labelText);
    label.htmlFor = id;
    const input = document.createElement('input');
    input.id = id;
    input.type = type;
    input.autocomplete = autocomplete;
    const error = h('p', 'profile-error');
    error.id = id + 'Error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    input.setAttribute('aria-describedby', error.id);
    wrap.append(label, input, error);
    return { wrap, input, error };
  }

  async function request(options) {
    let response;
    try {
      response = await authFetch('/auth/me', options);
    } catch (networkError) {
      throw { status: 0, serverMessage: '' };
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch (parseError) {
      payload = null;
    }
    if (!response.ok) {
      throw { status: response.status, serverMessage: (payload && payload.error && payload.error.message) || '' };
    }
    return payload;
  }

  function attach(trigger) {
    const L = window.ProfileLogic;
    let busy = false;

    const popup = h('div', 'profile-popup');
    popup.id = 'profilePopup';
    popup.hidden = true;
    const title = h('h2', null, 'Your account');
    title.id = 'profileTitle';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-labelledby', title.id);

    const close = button('profile-close', '×');
    close.setAttribute('aria-label', 'Close');
    const head = h('div', 'profile-head');
    head.append(title, close);

    // ---------- View: who is signed in ----------
    const view = h('div');
    const details = h('dl', 'profile-details');
    const edit = button('btn btn-secondary', 'Edit');
    view.append(details, edit);

    // ---------- Edit: the form ----------
    const formEl = h('form', 'profile-form');
    formEl.noValidate = true;
    formEl.method = 'post';
    formEl.hidden = true;
    const email = field('profileEmail', 'Email', 'email', 'email');
    const current = field('profileCurrentPassword', 'Current password', 'password', 'current-password');
    const next = field('profileNewPassword', 'New password (optional)', 'password', 'new-password');
    const message = h('p', 'profile-error');
    message.setAttribute('role', 'alert');
    message.hidden = true;
    const save = h('button', 'btn', 'Save');
    save.type = 'submit';
    const cancel = button('btn btn-secondary', 'Cancel');
    const actions = h('div', 'profile-actions');
    actions.append(save, cancel);
    formEl.append(email.wrap, current.wrap, next.wrap, message, actions);

    popup.append(head, view, formEl);
    trigger.setAttribute('aria-controls', popup.id);
    trigger.after(popup);

    // ---------- Showing the account ----------
    const storedUser = () => window.Auth.getUser() || {};

    function renderDetails() {
      details.replaceChildren();
      for (const row of L.accountRows(storedUser())) {
        details.append(h('dt', null, row.label), h('dd', null, row.value));
      }
    }

    // Keeps the stored session in step with the server (the token stays the same).
    function remember(account) {
      if (!window.Auth.getToken()) return;
      Auth.saveSession(Auth.getToken(), Object.assign({}, storedUser(), { id: account.id, email: account.email }));
      const name = String(storedUser().name || '').trim();
      const first = Array.from(name || account.email)[0];
      trigger.textContent = first ? first.toUpperCase() : '?';
      renderDetails();
    }

    // ---------- Switching between the two views ----------
    function clearPasswords() {
      current.input.value = '';
      next.input.value = '';
    }

    function showErrors(problems) {
      for (const [key, target] of [['email', email], ['currentPassword', current], ['newPassword', next]]) {
        const text = problems[key] || '';
        target.error.textContent = text;
        target.error.hidden = !text;
        target.input.setAttribute('aria-invalid', String(Boolean(text)));
      }
      message.textContent = problems.form || '';
      message.hidden = !problems.form;
      const bad = [email, current, next].find((target) => !target.error.hidden);
      if (bad) bad.input.focus();
    }

    function showView() {
      clearPasswords();
      showErrors({});
      formEl.hidden = true;
      view.hidden = false;
    }

    function showForm() {
      clearPasswords();
      showErrors({});
      email.input.value = String(storedUser().email || '');
      view.hidden = true;
      formEl.hidden = false;
      email.input.focus();
    }

    // ---------- Open and close ----------
    function open() {
      showView();
      renderDetails();
      popup.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      edit.focus();
      // Show what the server has now. If it cannot be reached, the stored details stay.
      request({ method: 'GET' }).then(remember, () => {});
    }

    function shut(returnFocus) {
      clearPasswords();
      popup.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) trigger.focus();
    }

    trigger.addEventListener('click', () => (popup.hidden ? open() : shut(true)));
    close.addEventListener('click', () => shut(true));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !popup.hidden) {
        event.preventDefault();
        shut(true);
      }
    });
    document.addEventListener('click', (event) => {
      if (popup.hidden || popup.contains(event.target) || trigger.contains(event.target)) return;
      // Focus goes back to the profile button, unless the click was on another control: taking
      // the cursor away from a field someone just clicked would be wrong.
      const control = event.target.closest && event.target.closest('a[href], button, input, select, textarea, summary, label');
      shut(!control);
    });
    edit.addEventListener('click', showForm);
    cancel.addEventListener('click', () => {
      showView();
      edit.focus();
    });

    // ---------- Saving ----------
    formEl.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      const typed = { email: email.input.value, currentPassword: current.input.value, newPassword: next.input.value };
      const before = storedUser().email;
      const problems = L.validate(typed, before);
      if (Object.keys(problems).length > 0) {
        showErrors(problems);
        return;
      }
      const patch = L.buildPatch(typed, before);
      clearPasswords();
      showErrors({});

      busy = true;
      save.disabled = true;
      save.textContent = 'Saving...';
      try {
        const account = await request({
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        remember(account);
        Shell.toast(L.successText(patch), 'success');
        if (!popup.hidden) {
          showView();
          edit.focus();
        }
      } catch (error) {
        const problem = L.describeError(error.status || 0, error.serverMessage);
        showErrors({ [problem.field]: problem.text });
        // Closed while saving: the message would not be seen inside the pop-up.
        if (popup.hidden) Shell.toast(problem.text, 'error');
      } finally {
        busy = false;
        save.disabled = false;
        save.textContent = 'Save';
      }
    });
  }

  // Registered after shell.js's handler (this file loads later), so the button already exists.
  document.addEventListener('DOMContentLoaded', () => {
    const trigger = document.querySelector('.profile-button');
    if (trigger) attach(trigger);
  });
})();
