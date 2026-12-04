// Account pop-up rules that need no browser: what to show, the form checks, the request body and
// error messages. profile.js uses these; the unit tests run this file on its own.
// The server is always the authority. These rules only decide what the pop-up shows and sends.
(function () {
  const MIN_PASSWORD_LENGTH = 8;
  // The same shape the server checks, so a typo is caught before a request is sent.
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const MAX_AVATAR_URL_LENGTH = 2048;
  const BAD_LINK = 'Enter a link that starts with http:// or https://.';

  const trimmed = (value) => String(value || '').trim();
  const emailChanged = (form, current) => trimmed(form.email).toLowerCase() !== trimmed(current.email).toLowerCase();
  const nameChanged = (form, current) => trimmed(form.name) !== trimmed(current.name);
  const avatarChanged = (form, current) => trimmed(form.avatarUrl) !== trimmed(current.avatarUrl);

  // The address of a picture that may be shown, or null: http or https only, the server's rule.
  function safeAvatarUrl(value) {
    const link = trimmed(value);
    if (!/^https?:\/\//i.test(link) || link.length > MAX_AVATAR_URL_LENGTH) return null;
    try {
      return new URL(link).href;
    } catch (error) {
      return null;
    }
  }

  // Only what the session really holds: the email, and the name when one was given.
  function accountRows(user) {
    const name = String(user.name || '').trim();
    const email = { label: 'Email', value: String(user.email || '') };
    return name ? [{ label: 'Name', value: name }, email] : [email];
  }

  // form = { name, email, avatarUrl, currentPassword, newPassword }; current is the account as it
  // was when the form opened. Returns one sentence per field that needs fixing (or `form` for the
  // whole form), or {} when it can be sent.
  function validate(form, current) {
    const problems = {};
    if (!EMAIL_PATTERN.test(trimmed(form.email))) {
      problems.email = 'Enter a valid email, like name@example.com.';
    }
    const link = trimmed(form.avatarUrl);
    if (link && avatarChanged(form, current)) {
      if (link.length > MAX_AVATAR_URL_LENGTH) {
        problems.avatarUrl = 'The picture link can be at most ' + MAX_AVATAR_URL_LENGTH + ' characters.';
      } else if (!safeAvatarUrl(link)) {
        problems.avatarUrl = BAD_LINK;
      }
    }
    if (!form.currentPassword) problems.currentPassword = 'Enter your current password.';
    if (form.newPassword && form.newPassword.length < MIN_PASSWORD_LENGTH) {
      problems.newPassword = 'Use at least ' + MIN_PASSWORD_LENGTH + ' characters.';
    }
    const changed =
      form.newPassword || emailChanged(form, current) || nameChanged(form, current) || avatarChanged(form, current);
    if (Object.keys(problems).length === 0 && !changed) problems.form = 'Change something first.';
    return problems;
  }

  // Only what changed. Passwords are sent exactly as typed, because spaces can be part of them.
  // An empty name or picture link removes it.
  function buildPatch(form, current) {
    const patch = { currentPassword: form.currentPassword };
    if (nameChanged(form, current)) patch.name = trimmed(form.name);
    if (emailChanged(form, current)) patch.email = trimmed(form.email);
    if (avatarChanged(form, current)) patch.avatarUrl = trimmed(form.avatarUrl);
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
        if (/something to change/i.test(message)) return at('form', message);
        if (/link/i.test(message)) return at('avatarUrl', message);
        if (/name/i.test(message)) return at('name', message);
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
    const changed = Object.keys(patch).filter((key) => key !== 'currentPassword').sort().join();
    if (changed === 'email') return 'Your email was updated.';
    if (changed === 'newPassword') return 'Your password was changed.';
    if (changed === 'email,newPassword') return 'Your email and password were updated.';
    return 'Your account was updated.';
  }

  window.ProfileLogic = { safeAvatarUrl, accountRows, validate, buildPatch, describeError, successText };
})();
