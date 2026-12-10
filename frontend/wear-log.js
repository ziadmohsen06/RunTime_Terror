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
    itemsPanel: document.getElementById('itemsPanel'),
    outfitPanel: document.getElementById('outfitPanel'),
    dateChips: document.getElementById('dateChips'),
    pickedDate: document.getElementById('pickedDate'),
    categoryChips: document.getElementById('categoryChips'),
    bar: document.getElementById('selectionBar'),
    barDate: document.getElementById('barDate'),
    barChips: document.getElementById('barChips'),
    barActions: document.getElementById('barActions'),
    summaryStatus: document.getElementById('summaryStatus'),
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
  // date and category are the chips of the "Pick items" tab; selected holds item ids in picking order.
  const view = { mode: 'items', filter: 'all', busy: false, date: 'today', category: 'all', selected: [] };
  // Photo links that failed once go straight to the icon tile when they are drawn again.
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
  // The server dates a wear in UTC, so "today" is read the same way.
  const todayIso = () => new Date().toISOString().slice(0, 10);

  function readForm() {
    const wornOn =
      view.mode === 'outfit' ? el.wornOn.value : L.dateValue(view.date, el.pickedDate.value, todayIso());
    return { mode: view.mode, itemIds: view.selected.slice(), outfitId: el.outfitChoice.value, wornOn };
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
    el.itemsPanel.hidden = mode === 'outfit';
    el.outfitPanel.hidden = mode !== 'outfit';
    // One submit button for both tabs: in the bar, or under the outfit fields.
    (mode === 'outfit' ? el.outfitPanel : el.barActions).appendChild(el.logButton);
    updateButton();
  }

  // A row of pill chips, one of them pressed. The chip keeps keyboard focus when it is redrawn.
  function renderChips(target, choices, current, onPick) {
    const focused = target.contains(document.activeElement);
    target.replaceChildren(
      ...choices.map((choice) => {
        const active = choice.key === current;
        const chip = h('button', 'chip' + (active ? ' is-active' : ''), choice.label);
        chip.type = 'button';
        chip.setAttribute('aria-pressed', String(active));
        chip.addEventListener('click', () => onPick(choice.key));
        return chip;
      })
    );
    if (focused) target.querySelector('.is-active').focus();
  }

  function renderDateChips() {
    renderChips(el.dateChips, L.DATE_CHOICES, view.date, pickDate);
    el.pickedDate.hidden = view.date !== 'pick';
    el.pickedDate.max = todayIso(); // the server refuses a future date too
  }

  function pickDate(choice) {
    view.date = choice;
    renderDateChips();
    renderBar();
    if (choice !== 'pick') return;
    el.pickedDate.focus();
    try {
      el.pickedDate.showPicker();
    } catch (error) {
      // Not every browser can open the calendar from code; the focused input still works.
    }
  }

  function renderCategoryChips() {
    const choices = L.categoryFilters(data.items);
    if (!choices.some((choice) => choice.key === view.category)) view.category = 'all';
    renderChips(el.categoryChips, choices, view.category, (key) => {
      view.category = key;
      renderCategoryChips();
      renderItemPicker();
    });
  }

  // The item's photo, or the Closet's icon tile when there is none or it is broken.
  function photoNode(item, className) {
    const tile = () => ItemPhoto.tile(item.category, className + ' wear-icon-tile', item.name);
    if (brokenPhotos.has(item.photoUrl)) return tile();
    const photo = ItemPhoto.image({
      url: item.photoUrl,
      alt: '', // the name is written next to the photo
      className,
      lazy: true,
      onBroken: (image) => {
        brokenPhotos.add(item.photoUrl);
        image.replaceWith(tile());
      },
    });
    return photo || tile();
  }

  // A tile is a button that behaves as a checkbox, so click, Space and Enter all toggle it.
  function pickTile(item) {
    const tile = h('button', 'wear-pick');
    tile.type = 'button';
    tile.dataset.id = String(item.id);
    tile.title = item.name; // the name is cut short under a small photo
    tile.setAttribute('role', 'checkbox');
    tile.setAttribute('aria-checked', String(view.selected.includes(item.id)));
    const check = h('span', 'wear-pick-check', '✓');
    check.setAttribute('aria-hidden', 'true');
    tile.append(
      photoNode(item, 'wear-pick-photo'),
      check,
      h('span', 'wear-pick-name', item.name),
      h('span', 'wear-pick-meta', [item.category, item.color].filter(Boolean).join(' · '))
    );
    tile.addEventListener('click', () => {
      view.selected = L.toggleSelection(view.selected, item.id);
      renderSelection();
    });
    return tile;
  }

  function renderItemPicker() {
    if (data.items.length === 0) {
      el.itemPicker.replaceChildren(stateBox('No clothes yet. Add some in your closet first.'));
      return;
    }
    el.itemPicker.replaceChildren(...L.filterByCategory(data.items, view.category).map(pickTile));
  }

  // Updates the ticks in place (so focus and loaded photos stay) and redraws the bar.
  function renderSelection() {
    for (const tile of el.itemPicker.querySelectorAll('.wear-pick')) {
      tile.setAttribute('aria-checked', String(view.selected.includes(Number(tile.dataset.id))));
    }
    renderBar();
  }

  function removePicked(id, index) {
    view.selected = L.removeSelection(view.selected, id);
    renderSelection();
    // The pressed button is gone: move on to the next chip, or back to the grid.
    const left = el.barChips.querySelectorAll('button');
    const next = left[Math.min(index, left.length - 1)] || el.itemPicker.querySelector('.wear-pick');
    if (next) next.focus();
  }

  // The bar slides up with the first pick and away with the last. It is taken out of the page
  // (hidden) once it has faded out, so it never leaves an empty box.
  let barTimer = null;
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function hideBarNow() {
    clearTimeout(barTimer);
    if (!el.bar.classList.contains('is-visible')) el.bar.hidden = true;
  }

  function showBar(visible) {
    clearTimeout(barTimer);
    if (visible) {
      if (el.bar.hidden) {
        el.bar.hidden = false;
        void el.bar.offsetHeight; // lets the slide start from the hidden position
      }
      el.bar.classList.toggle('is-visible', true);
      return;
    }
    el.bar.classList.toggle('is-visible', false);
    if (el.bar.hidden) return;
    if (reducedMotion()) hideBarNow();
    else barTimer = setTimeout(hideBarNow, 300); // if no transition end arrives
  }

  function renderBar() {
    const today = todayIso();
    const picked = L.summaryItems(view.selected, data.items);
    el.barDate.textContent = L.dateHeading(view.date, el.pickedDate.value, today);
    el.summaryStatus.textContent = L.selectionAnnouncement(picked.length, view.date, el.pickedDate.value, today);
    el.barChips.replaceChildren(
      ...picked.map((entry, index) => {
        const chip = h('li', 'wear-chip');
        const remove = h('button', 'wear-chip-remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', entry.removeLabel);
        remove.addEventListener('click', () => removePicked(entry.id, index));
        chip.append(h('span', null, entry.name), remove);
        return chip;
      })
    );
    showBar(L.barVisible(picked.length));
    updateButton();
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
    entry.append(photoNode(item, 'wear-thumb-photo'), h('span', 'wear-thumb-name', item.name));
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
    const today = todayIso();
    el.history.replaceChildren(...L.groupByDay(logs, data.items).map((day) => dayBlock(day, today)));
  }

  // ---------- Loading and errors ----------
  function render() {
    view.selected = L.keepSelection(view.selected, data.items);
    renderDateChips();
    renderCategoryChips();
    renderItemPicker();
    renderOutfits();
    renderStats();
    renderHistoryChips();
    renderHistory();
    renderBar();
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
      view.selected = [];
      view.date = 'today';
      renderDateChips();
      renderSelection();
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
  el.bar.addEventListener('transitionend', (event) => {
    if (event.target === el.bar && event.propertyName === 'opacity') hideBarNow();
  });
  el.pickedDate.addEventListener('input', renderBar);
  el.outfitChoice.addEventListener('change', updateButton);
  el.form.addEventListener('submit', submit);

  setMode('items');
  renderDateChips();
  renderBar();
  load();
})();
