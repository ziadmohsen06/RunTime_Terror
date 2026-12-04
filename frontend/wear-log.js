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
  // History days the person opened or closed, kept across filter changes and reloads.
  const openDays = new Map();
  const SVG_NS = 'http://www.w3.org/2000/svg';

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

  // Points right; wear-log.css turns it to point down when its day is open.
  function chevron() {
    const icon = document.createElementNS(SVG_NS, 'svg');
    const attributes = {
      class: 'wear-chevron', viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    };
    for (const [name, value] of Object.entries(attributes)) icon.setAttribute(name, value);
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M9 6l6 6-6 6');
    icon.appendChild(path);
    return icon;
  }

  // One day: a button row (Enter and Space work as on any button) and the list it opens.
  function dayRow(day, open) {
    const row = h('li', 'wear-day');
    const panel = h('ul', 'wear-day-items');
    panel.id = 'wear-day-' + day.date;
    panel.hidden = !open;
    panel.append(
      ...day.items.map((item) => {
        const line = h('li');
        line.append(h('span', 'wear-item-name', item.name), h('span', 'wear-item-detail', item.detail));
        return line;
      })
    );

    const toggle = h('button', 'wear-day-toggle');
    toggle.type = 'button';
    toggle.title = day.date;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-controls', panel.id);
    const count = h('span', 'count-badge wear-count', String(day.items.length));
    count.appendChild(h('span', 'wear-sr', day.items.length === 1 ? ' item' : ' items'));
    toggle.append(
      chevron(),
      h('span', 'wear-date', L.dayLabel(day.date)),
      count,
      h('span', 'wear-preview', L.previewText(day.items.map((item) => item.name)))
    );
    toggle.addEventListener('click', () => {
      const next = panel.hidden;
      openDays.set(day.date, next);
      panel.hidden = !next;
      toggle.setAttribute('aria-expanded', String(next));
    });

    row.append(toggle, panel);
    return row;
  }

  function renderHistory() {
    const logs = L.filterHistory(data.logs, view.filter, data.stats.weeklySummary);
    if (logs.length === 0) {
      el.history.replaceChildren(emptyRow(data.logs.length ? 'No wears in this period.' : 'Nothing logged yet.'));
      return;
    }
    // The most recent day of the whole history starts open, whichever filter is on.
    const newest = data.logs.reduce((latest, log) => (log.wornOn > latest ? log.wornOn : latest), '');
    el.history.replaceChildren(
      ...L.groupByDay(logs, data.items).map((day) => dayRow(day, L.isDayOpen(day.date, newest, openDays)))
    );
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
