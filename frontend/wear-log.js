// Wear Log page: log a saved outfit or picked items, see the stats and the history.
// Every API call goes through authFetch (adds the token, sends a 401 back to the login page).
// The rules that need no browser (request body, history filter, labels, error messages) live
// in wear-log-logic.js. Item names come from users, so the page only ever sets textContent.
(function () {
  const L = window.WearLogLogic;

  const el = {
    form: document.getElementById('logForm'),
    modeChips: document.getElementById('modeChips'),
    wornOn: document.getElementById('wornOn'),
    outfitField: document.getElementById('outfitField'),
    outfitChoice: document.getElementById('outfitChoice'),
    itemPicker: document.getElementById('itemPicker'),
    logButton: document.getElementById('logButton'),
    mostWorn: document.getElementById('mostWorn'),
    leastWorn: document.getElementById('leastWorn'),
    weekly: document.getElementById('weekly'),
    historyChips: document.getElementById('historyChips'),
    history: document.getElementById('history'),
  };

  // Everything shown comes from the server, apart from the form and the history filter.
  const data = { items: [], outfits: [], logs: [], stats: null };
  const view = { mode: 'items', filter: 'all', busy: false };
  // Photo links that failed once go straight to the icon tile when the history is drawn again.
  const brokenPhotos = new Set();

  // ---------- API ----------
  class ApiError extends Error {
    constructor(status, serverMessage) {
      super(serverMessage || '');
      this.status = status;
      this.serverMessage = serverMessage || '';
    }
  }

  async function request(method, url, body) {
    const options = { method };
    if (body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await authFetch(url, options);
    } catch (networkError) {
      throw new ApiError(0, '');
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (parseError) {
      payload = null;
    }
    if (!response.ok) {
      const message = payload && payload.error && typeof payload.error.message === 'string' ? payload.error.message : '';
      throw new ApiError(response.status, message);
    }
    return payload;
  }

  // ---------- Small UI helpers ----------
  function h(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function stateBox(text, loading) {
    const box = h('div', 'state');
    if (loading) box.appendChild(h('span', 'spinner'));
    box.appendChild(document.createTextNode(text));
    return box;
  }

  function emptyRow(text) {
    const row = h('li', 'list-row');
    row.appendChild(h('span', 'grow muted', text));
    return row;
  }

  // ---------- The form ----------
  function readForm() {
    const itemIds = Array.from(el.itemPicker.querySelectorAll('input:checked'), (box) => Number(box.value));
    return { mode: view.mode, itemIds, outfitId: el.outfitChoice.value, wornOn: el.wornOn.value };
  }

  function updateButton() {
    const form = readForm();
    el.logButton.disabled = view.busy || !L.canSubmit(form);
    el.logButton.textContent = view.busy ? 'Logging...' : L.submitLabel(form);
  }

  function setMode(mode) {
    view.mode = mode;
    for (const chip of el.modeChips.querySelectorAll('.chip')) {
      const active = chip.dataset.mode === mode;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    // A saved outfit replaces the item picker, so the two are never sent together.
    el.outfitField.hidden = mode !== 'outfit';
    el.itemPicker.hidden = mode === 'outfit';
    updateButton();
  }

  function renderItemPicker() {
    if (data.items.length === 0) {
      el.itemPicker.replaceChildren(stateBox('No clothes yet. Add some in your closet first.'));
      return;
    }
    // Keep what was ticked when the list is redrawn after logging or refreshing.
    const ticked = new Set(readForm().itemIds);
    el.itemPicker.replaceChildren(
      ...data.items.map((item) => {
        const label = h('label', 'wear-pick');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = String(item.id);
        box.checked = ticked.has(item.id);
        const text = h('div');
        text.append(h('strong', null, item.name), h('span', null, [item.category, item.color].filter(Boolean).join(' · ')));
        label.append(box, text);
        return label;
      })
    );
  }

  function renderOutfits() {
    const chosen = el.outfitChoice.value;
    // Placeholder shows in the closed box only; it is never a pickable choice.
    const placeholder = new Option(data.outfits.length ? 'Choose an outfit' : 'No saved outfits yet', '', true, true);
    placeholder.disabled = true;
    placeholder.hidden = data.outfits.length > 0;
    el.outfitChoice.replaceChildren(
      placeholder,
      ...data.outfits.map((outfit) => new Option(outfit.name, String(outfit.id)))
    );
    if (data.outfits.some((outfit) => String(outfit.id) === chosen)) el.outfitChoice.value = chosen;
  }

  // ---------- Stats ----------
  function usageRow(usage, detail) {
    const row = h('li', 'list-row');
    row.append(h('span', 'grow', usage.name), h('span', 'count-badge wear-count', detail));
    return row;
  }

  function fillList(target, usages, detail, emptyText) {
    target.replaceChildren(...(usages.length ? usages.map((u) => usageRow(u, detail(u))) : [emptyRow(emptyText)]));
  }

  function figure(value, label) {
    const box = h('div');
    box.append(h('span', 'wear-figure', String(value)), h('span', 'wear-figure-label', label));
    return box;
  }

  function renderStats() {
    const stats = data.stats;
    fillList(el.mostWorn, stats.mostWorn, (u) => L.timesLabel(u.count), 'Nothing logged yet.');
    fillList(el.leastWorn, stats.leastWorn, (u) => L.timesLabel(u.count), 'No clothes yet.');

    const week = stats.weeklySummary;
    const grid = h('div', 'wear-week');
    grid.append(
      figure(week.logCount, week.logCount === 1 ? 'day logged' : 'days logged'),
      figure(week.totalWears, 'items worn'),
      figure(week.distinctItems, 'different items')
    );
    el.weekly.replaceChildren(h('p', 'wear-range', week.weekStart + ' to ' + week.weekEnd), grid);
  }

  // ---------- History ----------
  function renderHistoryChips() {
    el.historyChips.replaceChildren(
      ...L.HISTORY_FILTERS.map((filter) => {
        const chip = h('button', 'chip' + (filter.key === view.filter ? ' is-active' : ''), filter.label);
        chip.type = 'button';
        chip.setAttribute('aria-pressed', String(filter.key === view.filter));
        chip.addEventListener('click', () => {
          view.filter = filter.key;
          renderHistoryChips();
          renderHistory();
        });
        return chip;
      })
    );
  }

  // A square photo (or the icon tile) with the name under it. The full name shows on hover.
  function thumbnail(item) {
    const entry = h('li', 'wear-thumb');
    entry.title = item.name;
    const tile = () => ItemPhoto.tile(item.category, 'wear-thumb-photo wear-thumb-tile');
    const photo = brokenPhotos.has(item.photoUrl)
      ? null
      : ItemPhoto.image({
          url: item.photoUrl,
          alt: '', // the name is written under the photo
          className: 'wear-thumb-photo',
          lazy: true,
          onBroken: (image) => {
            brokenPhotos.add(item.photoUrl);
            image.replaceWith(tile());
          },
        });
    entry.append(photo || tile(), h('span', 'wear-thumb-name', item.name));
    return entry;
  }

  // One day: the date on the left, its items on the right.
  function dayBlock(day, today) {
    const block = h('li', 'wear-day');
    const info = h('div', 'wear-day-info');
    const date = h('h3', 'wear-date', L.dayLabel(day.date));
    date.title = day.date;
    info.append(date, h('p', 'wear-day-meta', L.dayMeta(day.date, today, day.items.length)));
    const thumbs = h('ul', 'wear-thumbs');
    thumbs.append(...day.items.map(thumbnail));
    block.append(info, thumbs);
    return block;
  }

  function renderHistory() {
    const logs = L.filterHistory(data.logs, view.filter, data.stats.weeklySummary);
    if (logs.length === 0) {
      el.history.replaceChildren(emptyRow(data.logs.length ? 'No wears in this period.' : 'Nothing logged yet.'));
      return;
    }
    // The server dates a wear in UTC, so "today" is read the same way.
    const today = new Date().toISOString().slice(0, 10);
    el.history.replaceChildren(...L.groupByDay(logs, data.items).map((day) => dayBlock(day, today)));
  }

  // ---------- Loading and errors ----------
  function render() {
    renderItemPicker();
    renderOutfits();
    renderStats();
    renderHistoryChips();
    renderHistory();
    updateButton();
  }

  function showLoadFailure(error) {
    const box = h('div', 'notice notice-error');
    box.setAttribute('role', 'alert');
    box.appendChild(document.createTextNode(L.describeError(error.status || 0, error.serverMessage, 'load') + ' '));
    const retry = h('button', 'btn btn-secondary', 'Retry');
    retry.type = 'button';
    retry.addEventListener('click', load);
    box.appendChild(retry);
    el.itemPicker.replaceChildren(box);
    for (const target of [el.mostWorn, el.leastWorn, el.weekly, el.history]) target.replaceChildren();
  }

  async function refresh() {
    try {
      const [items, outfits, logs, stats] = await Promise.all([
        request('GET', '/items'),
        request('GET', '/outfits'),
        request('GET', '/wearlog'),
        request('GET', '/wearlog/stats'),
      ]);
      Object.assign(data, { items, outfits, logs, stats });
      render();
    } catch (error) {
      showLoadFailure(error);
    }
  }

  function load() {
    for (const target of [el.itemPicker, el.history]) target.replaceChildren(stateBox('Loading...', true));
    return refresh();
  }

  // ---------- Logging a wear ----------
  async function submit(event) {
    event.preventDefault();
    const form = readForm();
    if (view.busy || !L.canSubmit(form)) return;

    view.busy = true;
    updateButton();
    try {
      const log = await request('POST', '/wearlog', L.buildLogRequest(form));
      const count = log.itemIds.length;
      Shell.toast('Logged ' + count + (count === 1 ? ' item' : ' items') + ' for ' + log.wornOn + '.', 'success');
      el.form.reset();
      for (const box of el.itemPicker.querySelectorAll('input:checked')) box.checked = false;
    } catch (error) {
      Shell.toast(L.describeError(error.status || 0, error.serverMessage, 'log'), 'error');
    } finally {
      view.busy = false;
    }
    // Refresh after success and after a 404 alike: the stats change, or what was shown was out of date.
    await refresh();
  }

  el.modeChips.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (chip) setMode(chip.dataset.mode);
  });
  el.itemPicker.addEventListener('change', updateButton);
  el.outfitChoice.addEventListener('change', updateButton);
  el.form.addEventListener('submit', submit);

  setMode('items');
  load();
})();
