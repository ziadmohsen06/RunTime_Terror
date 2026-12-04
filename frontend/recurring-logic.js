// Recurring tasks page rules that need no browser: the tabs and the unread badge.
// recurring.js uses these; the unit tests run this file on its own.
(function () {
  const TABS = ['week', 'reminders', 'tasks'];
  const DEFAULT_TAB = 'week';

  // The usual tab keys: left and right wrap around, Home and End jump. Null for any other key.
  function tabAfterKey(current, key) {
    const at = TABS.indexOf(current);
    switch (key) {
      case 'ArrowRight':
        return TABS[(at + 1) % TABS.length];
      case 'ArrowLeft':
        return TABS[(at - 1 + TABS.length) % TABS.length];
      case 'Home':
        return TABS[0];
      case 'End':
        return TABS[TABS.length - 1];
      default:
        return null;
    }
  }

  const unreadCount = (reminders) => reminders.filter((reminder) => !reminder.read).length;

  // The number on the Reminders tab: hidden at 0. label says what the number means.
  function unreadBadge(count) {
    if (!count) return { hidden: true, text: '', label: '' };
    return { hidden: false, text: String(count), label: count + ' unread' };
  }

  window.RecurringLogic = { TABS, DEFAULT_TAB, tabAfterKey, unreadCount, unreadBadge };
})();
