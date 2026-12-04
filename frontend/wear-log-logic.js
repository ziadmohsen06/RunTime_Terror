// Wear Log page rules that need no browser: the request body, the history filter and day rows,
// labels and error messages. wear-log.js uses these; the unit tests run this file on its own.
// The server is always the authority. These rules only decide what the page shows and sends.
(function () {
  const HISTORY_FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'week', label: 'This week' },
    { key: 'earlier', label: 'Earlier' },
  ];

  // form = { mode: 'items' | 'outfit', itemIds: number[], outfitId: string, wornOn: string }

  // A saved outfit and a list of items are never sent together (the server refuses both).
  // The date is left out when it is empty, so the server uses today from its clock.
  function buildLogRequest(form) {
    const body = form.mode === 'outfit' ? { outfitId: Number(form.outfitId) } : { itemIds: form.itemIds.slice() };
    if (form.wornOn) body.wornOn = form.wornOn;
    return body;
  }

  function canSubmit(form) {
    return form.mode === 'outfit' ? form.outfitId !== '' : form.itemIds.length > 0;
  }

  function submitLabel(form) {
    if (form.mode === 'outfit') return form.outfitId !== '' ? 'Log this outfit' : 'Log what I wore';
    const count = form.itemIds.length;
    if (count === 0) return 'Log what I wore';
    return 'Log ' + count + (count === 1 ? ' item' : ' items');
  }

  // week = { weekStart, weekEnd } from GET /wearlog/stats, so "this week" always matches the
  // server's Monday-to-Sunday week. Dates are 'YYYY-MM-DD', which compare correctly as text.
  function filterHistory(logs, filter, week) {
    const inWeek = (log) => log.wornOn >= week.weekStart && log.wornOn <= week.weekEnd;
    if (filter === 'week') return logs.filter(inWeek);
    if (filter === 'earlier') return logs.filter((log) => log.wornOn < week.weekStart);
    return logs.slice();
  }

  // One row per day for the history, newest first. Logs of the same day are merged and an item is
  // listed once. An item deleted after it was worn keeps its place in the log.
  function groupByDay(logs, items) {
    const byId = new Map(items.map((item) => [item.id, item]));
    const idsByDate = new Map();
    for (const log of logs) {
      const ids = idsByDate.get(log.wornOn) || new Set();
      for (const id of log.itemIds) ids.add(id);
      idsByDate.set(log.wornOn, ids);
    }
    const describe = (id) => {
      const item = byId.get(id);
      if (!item) return { name: 'Removed item', detail: '' };
      return { name: item.name, detail: [item.category, item.color].filter(Boolean).join(' · ') };
    };
    return Array.from(idsByDate.keys())
      .sort()
      .reverse()
      .map((date) => ({ date, items: Array.from(idsByDate.get(date), describe) }));
  }

  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // '2026-12-04' -> 'Fri 4 Dec'. Read and written as UTC, so the visitor's time zone never moves the day.
  function dayLabel(isoDate) {
    const date = new Date(isoDate + 'T00:00:00Z');
    return WEEKDAYS[date.getUTCDay()] + ' ' + date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()];
  }

  const PREVIEW_COUNT = 3;

  // The one-line summary of a closed day. The page also cuts it with CSS when the row is narrow.
  function previewText(names) {
    const text = names.slice(0, PREVIEW_COUNT).join(', ');
    return names.length > PREVIEW_COUNT ? text + '…' : text;
  }

  // choices: Map of date -> open, for the days the person opened or closed themselves.
  function isDayOpen(date, newestDate, choices) {
    return choices.has(date) ? choices.get(date) : date === newestDate;
  }

  function timesLabel(count) {
    return count + (count === 1 ? ' time' : ' times');
  }

  function sentence(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
  }

  // The API answers { error: { message } }. People never see that JSON: every status becomes
  // a plain sentence. action is what the person was doing: 'load' | 'log'.
  function describeError(status, serverMessage, action) {
    if (!status) return 'Could not reach the server. Check your connection and try again.';
    switch (status) {
      case 400:
        return sentence(serverMessage) || 'Please check the date and what you picked, then try again.';
      case 401:
        return 'Your session has expired. Sending you to the login page...';
      case 403:
        return 'You can only log your own clothes.';
      case 404:
        return action === 'log'
          ? 'That item or outfit no longer exists. The page has been refreshed.'
          : 'Something you were looking at no longer exists. The page has been refreshed.';
      default:
        return 'Something went wrong on the server (error ' + status + '). Please try again.';
    }
  }

  window.WearLogLogic = {
    HISTORY_FILTERS,
    buildLogRequest,
    canSubmit,
    submitLabel,
    filterHistory,
    groupByDay,
    dayLabel,
    previewText,
    isDayOpen,
    timesLabel,
    describeError,
  };
})();
