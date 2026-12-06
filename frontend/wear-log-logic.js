// Wear Log page rules that need no browser: the request body, the date and category chips, the
// picked items, the history filter and day blocks, labels and error messages. wear-log.js uses
// these; load items-logic.js first (for the Closet's category list).
// The server is always the authority. These rules only decide what the page shows and sends.
(function () {
  const HISTORY_FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'week', label: 'This week' },
    { key: 'earlier', label: 'Earlier' },
  ];

  // form = { mode: 'items' | 'outfit', itemIds: number[], outfitId: string, wornOn: string | null }
  // wornOn is '' for today and null while "Pick date" has no date yet.

  // A saved outfit and a list of items are never sent together (the server refuses both).
  // The date is left out when it is empty, so the server uses today from its clock.
  function buildLogRequest(form) {
    const body = form.mode === 'outfit' ? { outfitId: Number(form.outfitId) } : { itemIds: form.itemIds.slice() };
    if (form.wornOn) body.wornOn = form.wornOn;
    return body;
  }

  function canSubmit(form) {
    if (form.wornOn === null) return false;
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
    if (date === today) return 'Today · ' + worn;
    return date === dayBefore(today) ? 'Yesterday · ' + worn : worn;
  }

  // ---------- Date chips ----------
  const DATE_CHOICES = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'pick', label: 'Pick date' },
  ];

  const dayBefore = (isoDate) => new Date(Date.parse(isoDate + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);

  // What is sent as wornOn. Today sends nothing, so the server uses its own clock.
  function dateValue(choice, picked, today) {
    if (choice === 'today') return '';
    if (choice === 'yesterday') return dayBefore(today);
    return picked || null;
  }

  // "Today, Fri 4 Dec", "Yesterday, Thu 3 Dec" or the picked date (with its year if it is another one).
  function dateHeading(choice, picked, today) {
    if (choice === 'today') return 'Today, ' + dayLabel(today);
    if (choice === 'yesterday') return 'Yesterday, ' + dayLabel(dayBefore(today));
    if (!picked) return 'Pick a date';
    const year = picked.slice(0, 4);
    return dayLabel(picked) + (year === today.slice(0, 4) ? '' : ' ' + year);
  }

  // ---------- Category chips ----------
  // The same free-text table as CATEGORY_SLOT on the Outfits page, written with the Closet's names.
  // A test fails if the Outfits page learns a word this table does not know.
  const CATEGORY_WORDS = {
    Tops: ['top', 't shirt', 'tee', 'tshirt', 'shirt', 'blouse', 'blouses', 'sweater', 'jumper', 'hoodie'],
    Bottoms: ['bottom', 'jeans', 'trousers', 'pants', 'chinos', 'skirt', 'shorts', 'sweatpants', 'joggers', 'leggings'],
    Dresses: ['dress'],
    Jackets: ['blazer', 'jacket', 'coat'],
    Shoes: ['shoes', 'sneakers', 'trainers', 'dress shoes', 'loafers', 'heels', 'boots', 'sandals'],
    Accessories: ['accessory'],
  };
  const GROUP_OF_WORD = new Map(
    Object.entries(CATEGORY_WORDS).flatMap(([group, words]) => words.map((word) => [word, group]))
  );

  // The chip an item belongs to: a Closet category, or its own word when neither page knows it.
  function categoryGroup(category) {
    const key = String(category || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    if (!key) return '';
    const fixed = window.ItemsLogic.CATEGORIES.find((name) => name.toLowerCase() === key);
    const known = fixed || GROUP_OF_WORD.get(key) || GROUP_OF_WORD.get(key.replace(/s$/, ''));
    return known || key.charAt(0).toUpperCase() + key.slice(1);
  }

  // All, then only the groups the user's items have: the Closet's order first, then the others A to Z.
  function categoryFilters(items) {
    const present = new Set(items.map((item) => categoryGroup(item.category)).filter(Boolean));
    const fixed = window.ItemsLogic.CATEGORIES.filter((name) => present.has(name));
    const others = Array.from(present).filter((name) => !fixed.includes(name)).sort();
    return [{ key: 'all', label: 'All' }, ...fixed.concat(others).map((name) => ({ key: name, label: name }))];
  }

  function filterByCategory(items, key) {
    return key === 'all' ? items.slice() : items.filter((item) => categoryGroup(item.category) === key);
  }

  // ---------- Picked items ----------
  // Ids are kept in the order they were picked. None of these change the list they are given.
  const removeSelection = (ids, id) => ids.filter((each) => each !== id);
  const toggleSelection = (ids, id) => (ids.includes(id) ? removeSelection(ids, id) : ids.concat(id));

  function keepSelection(ids, items) {
    const existing = new Set(items.map((item) => item.id));
    return ids.filter((id) => existing.has(id));
  }

  function summaryItems(ids, items) {
    const byId = new Map(items.map((item) => [item.id, item]));
    return keepSelection(ids, items).map((id) => {
      const name = byId.get(id).name;
      return { id, name, removeLabel: 'Remove ' + name };
    });
  }

  // The bar is there only while something is picked.
  const barVisible = (count) => count > 0;

  // What a screen reader hears when the selection changes: "3 items selected for today".
  function selectionAnnouncement(count, choice, picked, today) {
    if (count === 0) return '';
    const text = count + (count === 1 ? ' item' : ' items') + ' selected';
    if (choice === 'today') return text + ' for today';
    if (choice === 'yesterday') return text + ' for yesterday';
    if (!picked) return text;
    const year = picked.slice(0, 4);
    return text + ' for ' + dayLabel(picked) + (year === today.slice(0, 4) ? '' : ' ' + year);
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
    DATE_CHOICES,
    dateValue,
    dateHeading,
    categoryGroup,
    categoryFilters,
    filterByCategory,
    toggleSelection,
    removeSelection,
    keepSelection,
    summaryItems,
    barVisible,
    selectionAnnouncement,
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
