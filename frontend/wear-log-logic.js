// Wear Log page rules that need no browser: the request body, the history filter and day blocks,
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

  // What the history shows for each item id. An item deleted after it was worn keeps its place.
  function thumbnailList(itemIds, items) {
    const byId = new Map(items.map((item) => [item.id, item]));
    return itemIds.map((id) => {
      const item = byId.get(id);
      if (!item) return { name: 'Removed item', category: '', photoUrl: '' };
      return { name: item.name, category: item.category || '', photoUrl: item.photoUrl || '' };
    });
  }

  // One block per day for the history, newest first. Logs of the same day are merged and an item
  // is listed once.
  function groupByDay(logs, items) {
    const idsByDate = new Map();
    for (const log of logs) {
      const ids = idsByDate.get(log.wornOn) || new Set();
      for (const id of log.itemIds) ids.add(id);
      idsByDate.set(log.wornOn, ids);
    }
    return Array.from(idsByDate.keys())
      .sort()
      .reverse()
      .map((date) => ({ date, items: thumbnailList(Array.from(idsByDate.get(date)), items) }));
  }

  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // '2026-12-04' -> 'Fri 4 Dec'. Read and written as UTC, so the visitor's time zone never moves the day.
  function dayLabel(isoDate) {
    const date = new Date(isoDate + 'T00:00:00Z');
    return WEEKDAYS[date.getUTCDay()] + ' ' + date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()];
  }

  // "Today · 4 items", "Yesterday · 1 item", or just "2 items". Both dates are 'YYYY-MM-DD'.
  function dayMeta(date, today, count) {
    // A non-breaking space keeps "2 items" together when the narrow date column wraps.
    const worn = count + ' ' + (count === 1 ? 'item' : 'items');
    const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
    if (date === today) return 'Today · ' + worn;
    return date === yesterday ? 'Yesterday · ' + worn : worn;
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
    dayMeta,
    thumbnailList,
    timesLabel,
    describeError,
  };
})();
