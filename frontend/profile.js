// The account dialog opened by the profile button in the top right corner. shell.js builds the
// button; this file adds the dialog on every page that mounts the shell. Load it after shell.js
// and profile-logic.js. Text goes in through textContent, the picture through the src property.
// Passwords stay in their inputs only until they are read, and are sent only in the request body.
(function () {
  const L = window.ProfileLogic;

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

  // The first letter, replaced by the picture only once it has really loaded: a link that fails,
  // or "loads" with no pixels, simply leaves the letter.
  function paintAvatar(node, user) {
    const url = L.safeAvatarUrl(user.avatarUrl);
    node.dataset.picture = url || '';
    node.textContent = Shell.initialOf(user);
    if (!url) return;
    const image = document.createElement('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer'; // many image hosts refuse requests that carry another site as referrer
    image.addEventListener('load', () => {
      // The picture may have been changed again while this one was loading.
      if (image.naturalWidth === 0 || node.dataset.picture !== url) return;
      node.replaceChildren(image);
    });
    image.src = url;
  }

  function attach(trigger) {
    let busy = false;
    let version = 0; // goes up with every save
    let original = {}; // the account as it was when the form opened

    const dialog = h('dialog', 'profile-dialog');
    dialog.id = 'profilePopup';
    const title = h('h2', null, 'Your account');
    title.id = 'profileTitle';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', title.id);

    const close = button('profile-close', '×');
    close.setAttribute('aria-label', 'Close');
    const head = h('div', 'profile-head');
    head.append(title, close);

    // ---------- View: who is signed in ----------
    const view = h('div');
    const bigAvatar = h('span', 'profile-avatar-large');
    bigAvatar.setAttribute('aria-hidden', 'true'); // the name and email are written under it
    const summaryName = h('p', 'profile-name');
    const summaryEmail = h('p', 'profile-email');
    const summary = h('div', 'profile-summary');
    summary.append(bigAvatar, summaryName, summaryEmail);
    const details = h('dl', 'profile-details');
    const edit = button('btn', 'Edit');
    const logout = button('btn btn-secondary', 'Log out');
    const viewActions = h('div', 'profile-actions');
    viewActions.append(edit, logout);
    view.append(summary, details, viewActions);

    // ---------- Edit: the form ----------
    const formEl = h('form', 'profile-form');
    formEl.noValidate = true;
    formEl.method = 'post';
    formEl.hidden = true;
    const fields = {
      name: field('profileName', 'Name', 'text', 'name'),
      email: field('profileEmail', 'Email', 'email', 'email'),
      avatarUrl: field('profileAvatarUrl', 'Profile picture link (optional)', 'url', 'off'),
      currentPassword: field('profileCurrentPassword', 'Current password', 'password', 'current-password'),
      newPassword: field('profileNewPassword', 'New password (optional)', 'password', 'new-password'),
    };
    fields.avatarUrl.input.placeholder = 'https://example.com/me.jpg';
    const message = h('p', 'profile-error');
    message.setAttribute('role', 'alert');
    message.hidden = true;
    const save = h('button', 'btn', 'Save');
    save.type = 'submit';
    const cancel = button('btn btn-secondary', 'Cancel');
    const actions = h('div', 'profile-actions');
    actions.append(save, cancel);
    formEl.append(...Object.values(fields).map((each) => each.wrap), message, actions);

    const box = h('div', 'profile-box');
    box.append(head, view, formEl);
    dialog.append(box);
    trigger.setAttribute('aria-controls', dialog.id);
    trigger.after(dialog);

    // ---------- Showing the account ----------
    const storedUser = () => window.Auth.getUser() || {};

    function render() {
      const user = storedUser();
      const name = String(user.name || '').trim();
      paintAvatar(trigger, user);
      paintAvatar(bigAvatar, user);
      trigger.setAttribute('aria-label', name ? 'Account: ' + name : 'My account');
      summaryName.textContent = name;
      summaryName.hidden = !name;
      summaryEmail.textContent = String(user.email || '');
      details.replaceChildren();
      for (const row of L.accountRows(user)) {
        details.append(h('dt', null, row.label), h('dd', null, row.value));
      }
    }

    // Keeps the stored session in step with the server (the token stays the same).
    function remember(account) {
      if (!window.Auth.getToken()) return;
      const { id, email, name, avatarUrl } = account;
      Auth.saveSession(Auth.getToken(), Object.assign({}, storedUser(), { id, email, name, avatarUrl }));
      render();
    }

    // Shows what the server has now. If it cannot be reached, the stored details stay.
    function refresh() {
      const asked = version;
      request({ method: 'GET' }).then(
        (account) => {
          // An answer asked for before a save would put the old details back.
          if (asked === version) remember(account);
        },
        () => {}
      );
    }

    // ---------- Switching between the two views ----------
    function clearPasswords() {
      fields.currentPassword.input.value = '';
      fields.newPassword.input.value = '';
    }

    function showErrors(problems) {
      for (const [key, target] of Object.entries(fields)) {
        const text = problems[key] || '';
        target.error.textContent = text;
        target.error.hidden = !text;
        target.input.setAttribute('aria-invalid', String(Boolean(text)));
      }
      message.textContent = problems.form || '';
      message.hidden = !problems.form;
      const bad = Object.values(fields).find((target) => !target.error.hidden);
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
      const user = storedUser();
      original = { name: user.name || '', email: user.email || '', avatarUrl: user.avatarUrl || '' };
      for (const key of Object.keys(original)) fields[key].input.value = original[key];
      view.hidden = true;
      formEl.hidden = false;
      fields.name.input.focus();
    }

    // ---------- Open and close ----------
    function open() {
      showView();
      render();
      dialog.showModal();
      document.documentElement.classList.add('profile-open');
      trigger.setAttribute('aria-expanded', 'true');
      edit.focus();
      refresh();
    }

    // Runs however the dialog was closed: Escape, the backdrop or the X.
    dialog.addEventListener('close', () => {
      clearPasswords();
      const toasts = dialog.querySelector('.toast-region');
      if (toasts) document.body.appendChild(toasts);
      document.documentElement.classList.remove('profile-open');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus();
    });

    // A modal dialog covers the page, so a toast has to sit inside it to be seen.
    function notify(text, type) {
      const toast = Shell.toast(text, type);
      if (dialog.open) dialog.appendChild(toast.parentNode);
    }

    trigger.addEventListener('click', open);
    close.addEventListener('click', () => dialog.close());
    // A click on the dimmed backdrop lands on the dialog itself. The press must start there too,
    // so that selecting text and letting go outside does not close it.
    let pressedBackdrop = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedBackdrop = event.target === dialog;
    });
    dialog.addEventListener('click', (event) => {
      if (pressedBackdrop && event.target === dialog) dialog.close();
    });
    // Tab and Shift+Tab wrap around inside the dialog.
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll('button, input')).filter(
        (node) => !node.disabled && node.offsetParent !== null
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    edit.addEventListener('click', showForm);
    logout.addEventListener('click', () => window.Auth.logout());
    cancel.addEventListener('click', () => {
      showView();
      edit.focus();
    });

    // ---------- Saving ----------
    formEl.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      const typed = {};
      for (const [key, target] of Object.entries(fields)) typed[key] = target.input.value;
      const problems = L.validate(typed, original);
      if (Object.keys(problems).length > 0) {
        showErrors(problems);
        return;
      }
      const patch = L.buildPatch(typed, original);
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
        version += 1;
        remember(account);
        if (dialog.open) {
          showView();
          edit.focus();
        }
        notify(L.successText(patch), 'success');
      } catch (error) {
        const problem = L.describeError(error.status || 0, error.serverMessage);
        showErrors({ [problem.field]: problem.text });
        // Closed while saving: the message would not be seen inside the dialog.
        if (!dialog.open) notify(problem.text, 'error');
      } finally {
        busy = false;
        save.disabled = false;
        save.textContent = 'Save';
      }
    });

    // The picture is not part of the login answer, so it is fetched once when the page opens.
    render();
    refresh();
  }

  // Registered after shell.js's handler (this file loads later), so the button already exists.
  document.addEventListener('DOMContentLoaded', () => {
    const trigger = document.querySelector('.profile-button');
    if (trigger) attach(trigger);
  });
})();
