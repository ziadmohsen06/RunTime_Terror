// Account pop-up rules that need no browser: what to show, the form checks, the request body and
// error messages. profile.js uses these; the unit tests run this file on its own.
// The server is always the authority. These rules only decide what the pop-up shows and sends.
(function () {
  const MIN_PASSWORD_LENGTH = 8;
  // The same shape the server checks, so a typo is caught before a request is sent.
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const normalise = (email) => String(email || '').trim().toLowerCase();
  const emailChanged = (form, currentEmail) => normalise(form.email) !== normalise(currentEmail);

  // Only what the session really holds: the email, and the name when one was given.
  function accountRows(user) {
    const name = String(user.name || '').trim();
    const email = { label: 'Email', value: String(user.email || '') };
    return name ? [{ label: 'Name', value: name }, email] : [email];
  }

  // form = { email, currentPassword, newPassword }. Returns one sentence per field that needs
  // fixing (or `form` for the whole form), or {} when it can be sent.
  function validate(form, currentEmail) {
    const problems = {};
    if (!EMAIL_PATTERN.test(String(form.email || '').trim())) {
      problems.email = 'Enter a valid email, like name@example.com.';
    }
    if (!form.currentPassword) problems.currentPassword = 'Enter your current password.';
    if (form.newPassword && form.newPassword.length < MIN_PASSWORD_LENGTH) {
      problems.newPassword = 'Use at least ' + MIN_PASSWORD_LENGTH + ' characters.';
    }
    if (Object.keys(problems).length === 0 && !form.newPassword && !emailChanged(form, currentEmail)) {
      problems.form = 'Change your email or enter a new password first.';
    }
    return problems;
  }

  // Only what changed. Passwords are sent exactly as typed, because spaces can be part of them.
  function buildPatch(form, currentEmail) {
    const patch = { currentPassword: form.currentPassword };
    if (emailChanged(form, currentEmail)) patch.email = String(form.email).trim();
    if (form.newPassword) patch.newPassword = form.newPassword;
    return patch;
  }

  function sentence(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
  }

  // Returns { field, text }: field is the input the message belongs to, or 'form'.
  function describeError(status, serverMessage) {
    const at = (field, text) => ({ field, text });
    if (!status) return at('form', 'Could not reach the server. Check your connection and try again.');
    switch (status) {
      case 400: {
        const message = sentence(serverMessage) || 'Please check what you typed and try again.';
        if (/current password/i.test(message)) return at('currentPassword', message);
        if (/email or a new password/i.test(message)) return at('form', message);
        if (/email/i.test(message)) return at('email', message);
        return at(/password/i.test(message) ? 'newPassword' : 'form', message);
      }
      case 401:
        return at('form', 'Your session has expired. Sending you to the login page...');
      case 403:
        return at('currentPassword', 'Current password is wrong.');
      case 409:
        return at('email', "That email's already taken.");
      case 429:
        return at('form', 'Too many wrong passwords. Please wait 15 minutes and try again.');
      default:
        return at('form', 'Something went wrong on the server (error ' + status + '). Please try again.');
    }
  }

  function successText(patch) {
    if (patch.email && patch.newPassword) return 'Your email and password were updated.';
    return patch.email ? 'Your email was updated.' : 'Your password was changed.';
  }

  window.ProfileLogic = { accountRows, validate, buildPatch, describeError, successText };
})();
