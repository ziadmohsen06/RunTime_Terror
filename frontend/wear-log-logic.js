// Wear Log page rules that need no browser: the request body, the history filter, labels
// and error messages. wear-log.js uses these; the unit tests run this file on its own.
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

  // namesById: Map of item id -> item name. An item deleted after it was worn keeps its log.
  function describeLog(log, namesById) {
    return { wornOn: log.wornOn, names: log.itemIds.map((id) => namesById.get(id) || 'Removed item') };
  }

  function timesLabel(count) {
    return count + (count === 1 ? ' time' : ' times');
  }

  function lastWornLabel(lastWornOn) {
    return lastWornOn ? 'Last worn ' + lastWornOn : 'Never worn';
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
    describeLog,
    timesLabel,
    lastWornLabel,
    describeError,
  };
})();
