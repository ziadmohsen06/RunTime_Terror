// Recurring tasks page rules that need no browser: the Monday-to-Sunday week, how a day is worded,
// and the reminders header. recurring.js uses these; the unit tests run this file on its own.
(function () {
  const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
  const DAY_NAMES = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday' };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAY_MS = 24 * 60 * 60 * 1000;

  // "2026-12-07" as a UTC timestamp, so adding days never meets a daylight-saving change.
  function toTime(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  }

  function toIso(time) {
    return new Date(time).toISOString().slice(0, 10);
  }

  // 0 for Monday up to 6 for Sunday.
  function weekdayIndex(iso) {
    return (new Date(toTime(iso)).getUTCDay() + 6) % 7;
  }

  // The browser's own calendar day, written as year-month-day. The only use of the clock: it is
  // passed to weekDays as "today".
  function localIso(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  // Seven days, Monday to Sunday. The dates come from the week the tasks belong to (their due dates),
  // not from the browser clock; with no tasks there is no week to read, so the dates are null.
  // Each day's tasks are sorted by due date, then title.
  function weekDays(occurrences, todayIso) {
    const first = occurrences.length ? occurrences[0].dueDate : null;
    const monday = first ? toTime(first) - weekdayIndex(first) * DAY_MS : null;
    return DAYS.map((dayOfWeek, index) => {
      const dateIso = monday === null ? null : toIso(monday + index * DAY_MS);
      return {
        dayOfWeek,
        dateIso,
        isToday: dateIso !== null && dateIso === todayIso,
        items: occurrences
          .filter((occurrence) => weekdayIndex(occurrence.dueDate) === index)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title)),
      };
    });
  }

  // The words for one day: the short name, the date line ("Today" for today), and the heading a
  // screen reader hears.
  function dayLabels(day) {
    const name = DAY_NAMES[day.dayOfWeek];
    const [, month, date] = day.dateIso ? day.dateIso.split('-').map(Number) : [];
    const dateText = day.dateIso ? MONTHS[month - 1] + ' ' + date : '';
    const spoken = dateText ? name + ', ' + dateText + (day.isToday ? ' (today)' : '') : name;
    return { short: name.slice(0, 3), dateText: day.isToday ? 'Today' : dateText, spoken };
  }

  const unreadCount = (reminders) => reminders.filter((reminder) => !reminder.read).length;

  // The number on the Reminders header: hidden at 0. label says what the number means.
  function unreadBadge(count) {
    if (!count) return { hidden: true, text: '', label: '' };
    return { hidden: false, text: String(count), label: count + ' unread' };
  }

  // The Reminders section starts open only when there is something to read.
  const shouldOpenReminders = (reminders) => unreadCount(reminders) > 0;

  window.RecurringLogic = { weekDays, dayLabels, localIso, unreadCount, unreadBadge, shouldOpenReminders };
})();
