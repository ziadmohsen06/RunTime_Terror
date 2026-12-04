// Closet page: add, edit and delete items, and filter the list.
// Every API call goes through authFetch (adds the token, sends a 401 back to the login page).
// The rules that need no browser (fixed lists, edit requests, selection, messages) live in
// items-logic.js. Item names come from users, so the page only ever sets textContent.
(function () {
  const L = window.ItemsLogic;
  const byId = (id) => document.getElementById(id);

  const el = {
    form: byId('itemForm'),
    formMessage: byId('formMessage'),
    addButton: byId('addButton'),
    name: byId('name'),
    category: byId('category'),
    color: byId('color'),
    season: byId('season'),
    fabric: byId('fabric'),
    photoUrl: byId('photoUrl'),
    editDialog: byId('editDialog'),
    editForm: byId('editForm'),
    editName: byId('editName'),
    editCategory: byId('editCategory'),
    editColor: byId('editColor'),
    editSeason: byId('editSeason'),
    editFabric: byId('editFabric'),
    editPhotoUrl: byId('editPhotoUrl'),
    editMessage: byId('editMessage'),
    editLockHint: byId('editLockHint'),
    editSave: byId('editSaveButton'),
    editCancel: byId('cancelEditButton'),
    search: byId('searchName'),
    photoCheck: byId('photoCheck'),
    editPhotoCheck: byId('editPhotoCheck'),
    discardBar: byId('discardBar'),
    keepEditing: byId('keepEditingButton'),
    discard: byId('discardButton'),
    list: byId('itemsList'),
    count: byId('itemCount'),
    statusFilters: byId('statusFilters'),
    selectMode: byId('selectModeButton'),
    bulkBar: byId('bulkBar'),
    selectedCount: byId('selectedCount'),
    selectAll: byId('selectAllButton'),
    deleteSelected: byId('deleteSelectedButton'),
    confirmBar: byId('confirmBar'),
    confirmText: byId('confirmText'),
    confirmDelete: byId('confirmDeleteButton'),
    keep: byId('keepButton'),
    bulkResult: byId('bulkResult'),
  };

  const state = { items: [], status: '', editing: null, selectMode: false, selected: [], busy: false };

  // ---------- Small UI helpers ----------
  function h(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function icon(paths) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }
  const PEN = ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'];
  const CHECK = ['M20 6 9 17l-5-5'];
  const SEARCH = ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3'];
  // One simple line icon per category, drawn in the photo slot of a card that has no photo.
  const HANGER = [
    'M12 7a2.5 2.5 0 1 0-2.5-2.5',
    'M12 7v3',
    'M12 10L3 17.5a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 10z',
  ];
  const CATEGORY_ICONS = {
    tops: [
      'M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
    ],
    bottoms: ['M7 3h10l2 18h-5.5L12 9l-1.5 12H5z', 'M7.4 7h9.2'],
    dresses: ['M9 2l1.5 5L8 11l-4 11h16l-4-11-2.5-4L15 2', 'M8 11h8'],
    jackets: ['M9 3 4 5 2 16l4 1v4h12v-4l4-1-2-11-5-2-3 4z', 'M12 7v14', 'M8.5 14.5h1.5', 'M14 14.5h1.5'],
    shoes: ['M2 16v-4l6-1 3-4 3 3h4a4 4 0 0 1 4 4v2z', 'M2 19h20'],
    accessories: [
      'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
      'M12 9.5V12l1.5 1.5',
      'M9 7l.7-4h4.6l.7 4',
      'M9 17l.7 4h4.6l.7-4',
    ],
  };
  const categoryIcon = (category) => CATEGORY_ICONS[String(category || '').trim().toLowerCase()] || HANGER;

  function showMessage(message, type) {
    el.formMessage.textContent = message;
    el.formMessage.className = type ? 'notice notice-' + type : '';
  }

  // The count badge next to "My items" shows a number; the full sentence is its accessible name.
  function setCount(sentenceText, shortText) {
    el.count.textContent = shortText;
    el.count.setAttribute('aria-label', sentenceText);
    el.count.title = sentenceText;
  }

  function showState(message, loading) {
    const box = h('div', 'state');
    box.style.gridColumn = '1 / -1';
    if (loading) box.appendChild(h('span', 'spinner'));
    box.appendChild(document.createTextNode(message));
    el.list.replaceChildren(box);
  }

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
    // A 401 means the session is over: authFetch has already cleared the page and is taking the
    // visitor to the login page (which explains why). This call never settles, so no error toast or
    // message shows up on the way out.
    if (response.status === 401) return new Promise(() => {});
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

  const sentence = (error) => L.describeError(error.status || 0, error.serverMessage);

  // ---------- Item cards ----------
  // A photo that failed to load is remembered, so its card is drawn again with the category-icon
  // tile instead. The card keeps its place: the order only looks at whether the
  // item has a usable link, not at whether the picture loaded. Saving a new link clears the mark.
  const brokenPhotos = new Set();
  const hasSafeUrl = (item) => L.safePhotoUrl(item.photoUrl) !== null;
  const hasPhoto = (item) => hasSafeUrl(item) && !brokenPhotos.has(item.id);

  function photoNode(item) {
    const image = h('img', 'item-photo');
    image.alt = item.name;
    // Loaded at once (not lazily), so a broken link is found and its card settles straight away.
    image.referrerPolicy = 'no-referrer'; // many image hosts refuse requests that carry another site as referrer
    const markBroken = () => {
      if (brokenPhotos.has(item.id)) return;
      brokenPhotos.add(item.id);
      renderItems();
    };
    image.addEventListener('error', markBroken);
    // Some hosts answer with something that "loads" but is not a picture (no pixels): that is broken too.
    image.addEventListener('load', () => {
      if (image.naturalWidth === 0) markBroken();
    });
    image.src = L.safePhotoUrl(item.photoUrl);
    return image;
  }

  // Display only: the first letter of a word the person typed in lower case is shown in capitals.
  const cap = (text) => String(text).replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

  function placeholderNode(item) {
    const tile = h('div', 'item-photo item-photo-placeholder');
    tile.setAttribute('aria-hidden', 'true');
    tile.appendChild(icon(categoryIcon(item.category)));
    return tile;
  }

  function createItemCard(cell) {
    const item = cell.item;
    // Every card keeps the photo column: the photo, or a tile with the category icon when there is none.
    // The left edge takes the status colour (edge-clean, edge-dirty, edge-laundry, edge-ironing).
    const card = h('article', 'card item-card has-photo edge-' + Shell.statusInfo(item.status).key);

    const body = h('div', 'item-body');
    const name = h('h3', null, cap(item.name));
    name.title = cap(item.name); // the name is cut to two lines; the full name shows on hover
    // Detail lines are cut to one line each; the full text shows on hover.
    // "Season: Winter" shows its label muted and its value in the normal text colour.
    const detail = (className, rawText) => {
      const text = rawText.replace(/(^|: | · )(\p{Ll})/gu, (match, lead, letter) => lead + letter.toUpperCase());
      const line = h('p', className);
      const split = text.indexOf(': ');
      if (split > 0) {
        line.append(h('span', 'item-label', text.slice(0, split + 1)), document.createTextNode(text.slice(split + 1)));
      } else {
        line.textContent = text;
      }
      line.title = text;
      return line;
    };
    body.append(
      name,
      Shell.statusChip(item.status),
      detail('muted', item.category + ' · ' + item.color),
      detail(null, 'Season: ' + item.season),
      detail(null, 'Fabric: ' + item.fabric)
    );
    card.appendChild(body);
    card.appendChild(cell.photo ? photoNode(item) : placeholderNode(item));

    if (state.selectMode) {
      const picked = state.selected.includes(item.id);
      card.classList.add('is-selectable');
      card.classList.toggle('is-selected', picked);
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-pressed', String(picked));
      card.setAttribute('aria-label', 'Select ' + item.name);
      const mark = h('span', 'select-mark');
      mark.appendChild(icon(CHECK));
      card.appendChild(mark);
      const toggle = () => {
        if (state.busy) return;
        state.selected = L.toggleSelection(state.selected, item.id);
        hideConfirm();
        renderItems();
        renderBulkBar();
      };
      card.addEventListener('click', toggle);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      });
    } else {
      const pen = h('button', 'icon-button');
      pen.type = 'button';
      pen.setAttribute('aria-label', 'Edit ' + item.name);
      pen.title = 'Edit';
      pen.appendChild(icon(PEN));
      pen.addEventListener('click', () => startEdit(item));
      card.appendChild(pen);
    }
    return card;
  }

  // What the list shows: the server's (already filtered) items, narrowed by the status chip and the
  // name search, which work in the page.
  function visibleItems() {
    const search = el.search.value;
    return state.items.filter((i) => L.matchesFilters(i, { status: state.status, search }));
  }

  // Only items that are selected AND shown can be deleted, so a hidden item is never removed.
  function visibleSelected() {
    return visibleItems().filter((item) => state.selected.includes(item.id));
  }

  // Any filter change starts a fresh selection (it would otherwise point at items no longer shown).
  function clearSelection() {
    state.selected = [];
    hideConfirm();
  }

  // The filters and search as they are now (the server ones from the inputs, the rest from state).
  function currentFilters() {
    return {
      category: el.filterCategory.value,
      season: el.filterSeason.value,
      color: el.filterColor.value.trim(),
      status: state.status,
      search: el.search.value.trim(),
    };
  }

  // An empty list says why, with the one action that helps. textContent only.
  function showEmpty() {
    const box = h('div', 'state empty-state');
    box.style.gridColumn = '1 / -1';
    const filtered = L.filtersActive(currentFilters());
    const badge = h('span', 'empty-icon');
    badge.appendChild(icon(filtered ? SEARCH : HANGER));
    box.appendChild(badge);
    if (!filtered) {
      box.appendChild(h('p', null, 'Your closet is empty. Add your first item above.'));
      const add = h('button', 'btn', 'Add an item');
      add.type = 'button';
      add.addEventListener('click', () => el.name.focus());
      box.appendChild(add);
    } else {
      box.appendChild(h('p', null, 'No items match these filters.'));
    }
    el.list.replaceChildren(box);
  }

  function renderItems() {
    const items = visibleItems();
    setCount(L.countText(items.length), String(items.length));
    updateChipCounts();
    if (items.length === 0) {
      showEmpty();
      return;
    }
    // Every card has the same photo slot (the photo, or the category-icon tile), so the list keeps
    // its natural order.
    const cells = items.map((item) => ({ item, photo: hasPhoto(item) }));
    el.list.replaceChildren(...cells.map(createItemCard));
  }

  // Each load gets a number. A response that comes back after a newer load started is ignored, so
  // fast filter changes never end up showing an older list.
  let loadCounter = 0;

  async function loadItems() {
    const load = ++loadCounter;
    setCount('Loading items...', '…');
    showState('Loading your closet...', true);

    const params = new URLSearchParams();
    const category = el.filterCategory.value;
    const color = el.filterColor.value.trim();
    const season = el.filterSeason.value;
    if (category) params.set('category', category);
    if (color) params.set('color', color);
    if (season) params.set('season', season);

    try {
      const items = await request('GET', '/items?' + params.toString());
      if (load !== loadCounter) return;
      state.items = items;
      // Forget a selected item that is no longer in the list.
      const present = new Set(state.items.map((i) => i.id));
      state.selected = state.selected.filter((id) => present.has(id));
      renderItems();
      renderBulkBar();
    } catch (error) {
      if (load !== loadCounter) return;
      setCount('Could not load items.', '!');
      showState(sentence(error), false);
      Shell.toast(sentence(error), 'error');
    }
  }

  el.filterCategory = byId('filterCategory');
  el.filterColor = byId('filterColor');
  el.filterSeason = byId('filterSeason');

  // ---------- Add form ----------
  function setCategoryOptions(select, current) {
    const options = [h('option', null, 'Choose category')];
    options[0].value = '';
    for (const category of L.categoryOptions(current)) {
      const option = h('option', null, category);
      option.value = category;
      options.push(option);
    }
    select.replaceChildren(...options);
  }

  async function submitAdd(event) {
    event.preventDefault();
    if (state.busy) return;
    const item = {
      name: el.name.value.trim(),
      category: el.category.value,
      color: el.color.value.trim(),
      season: el.season.value,
      fabric: el.fabric.value.trim(),
    };
    if (el.photoUrl.value.trim()) item.photoUrl = el.photoUrl.value.trim();

    el.addButton.disabled = true;
    showMessage('Adding your item...');
    try {
      const added = await request('POST', '/items', item);
      el.form.reset();
      updatePhotoCheck(el.photoUrl, el.photoCheck);
      // Said once, in a toast. The inline message is only for "Adding..." and errors.
      showMessage('');
      // If the filters or search would hide the new item, they are cleared so it can be seen.
      if (L.filtersActive(currentFilters()) && !L.matchesFilters(added || item, currentFilters())) {
        Shell.toast('Item added. Filters were cleared so you can see it.', 'success');
        clearAllFilters();
      } else {
        Shell.toast('Item added successfully!', 'success');
        await loadItems();
      }
    } catch (error) {
      showMessage(sentence(error), 'error');
      Shell.toast(sentence(error), 'error');
    } finally {
      el.addButton.disabled = false;
    }
  }

  // ---------- Edit pop-up (a modal dialog) ----------
  function editValues() {
    return {
      name: el.editName.value,
      category: el.editCategory.value,
      color: el.editColor.value,
      season: el.editSeason.value,
      fabric: el.editFabric.value,
      photoUrl: el.editPhotoUrl.value,
    };
  }

  function showEditMessage(message, type) {
    el.editMessage.textContent = message;
    el.editMessage.className = type ? 'notice notice-' + type : '';
  }

  function closeEdit() {
    hideDiscard();
    state.editing = null;
    if (el.editDialog.open) el.editDialog.close();
  }

  // ---------- Closing with unsaved changes ----------
  // Cancel, a click on the dimmed area and Escape all come here. With no changes the pop-up closes
  // at once; with changes, an inline bar asks first (never window.confirm).
  function hasChanges() {
    return Boolean(state.editing) && Object.keys(L.buildPatch(state.editing, editValues())).length > 0;
  }

  function hideDiscard() {
    el.discardBar.hidden = true;
  }

  function requestCloseEdit() {
    if (!hasChanges()) {
      closeEdit();
      return;
    }
    el.discardBar.hidden = false;
    el.keepEditing.focus();
  }

  function startEdit(item) {
    if (state.selectMode) setSelectMode(false);
    state.editing = item;
    setCategoryOptions(el.editCategory, item.category);
    el.editName.value = item.name;
    el.editCategory.value = L.categoryOptions(item.category).find((c) => c.toLowerCase() === item.category.toLowerCase());
    el.editColor.value = item.color;
    el.editSeason.value = item.season;
    el.editFabric.value = item.fabric;
    el.editPhotoUrl.value = item.photoUrl || '';
    updatePhotoCheck(el.editPhotoUrl, el.editPhotoCheck);
    const locked = L.colorFabricLocked(item.status);
    el.editColor.disabled = locked;
    el.editFabric.disabled = locked;
    el.editLockHint.hidden = !locked;
    el.editSave.disabled = false;
    showEditMessage('');
    hideDiscard();
    el.editDialog.showModal();
    el.editName.focus();
  }

  async function submitEdit(event) {
    event.preventDefault();
    const editing = state.editing;
    if (!editing || el.editSave.disabled) return;

    const patch = L.buildPatch(editing, editValues());
    if (Object.keys(patch).length === 0) {
      closeEdit();
      Shell.toast('Nothing was changed.', 'success');
      return;
    }

    el.editSave.disabled = true;
    showEditMessage('Saving your changes...');
    try {
      await request('PATCH', '/items/' + editing.id, patch);
      // A new photo link gets a fresh try, even if the old one had failed to load.
      if ('photoUrl' in patch) brokenPhotos.delete(editing.id);
      closeEdit();
      Shell.toast('Item updated.', 'success');
      await loadItems();
    } catch (error) {
      // The pop-up stays open so the person can fix the problem, except when the item is gone.
      showEditMessage(sentence(error), 'error');
      if (error.status === 404) {
        closeEdit();
        Shell.toast(sentence(error), 'error');
        await loadItems();
      }
    } finally {
      el.editSave.disabled = false;
    }
  }

  // ---------- Select mode and delete ----------
  function setBusy(flag) {
    state.busy = flag;
    renderBulkBar();
  }

  function hideConfirm() {
    el.confirmBar.hidden = true;
  }

  function renderBulkBar() {
    const picked = visibleSelected().length;
    const shown = visibleItems().length;
    el.bulkBar.hidden = !state.selectMode;
    el.selectedCount.textContent = L.selectedText(picked);
    el.deleteSelected.disabled = state.busy || picked === 0;
    el.selectAll.disabled = state.busy || shown === 0;
    el.selectAll.textContent = picked === shown && picked > 0 ? 'Clear selection' : 'Select all';
    el.confirmDelete.disabled = state.busy;
    el.keep.disabled = state.busy;
    el.selectMode.disabled = state.busy;
  }

  function setSelectMode(on) {
    state.selectMode = on;
    state.selected = [];
    hideConfirm();
    el.selectMode.textContent = on ? 'Done' : 'Select';
    el.selectMode.setAttribute('aria-pressed', String(on));
    // The longer label only while off; while on, the visible "Done" is the name (so "click Done" works
    // for speech users).
    if (on) el.selectMode.removeAttribute('aria-label');
    else el.selectMode.setAttribute('aria-label', 'Select items to delete');
    renderItems();
    renderBulkBar();
  }

  function renderResult(summary) {
    const box = h('div', 'notice ' + (summary.tone === 'success' ? 'notice-success' : 'notice-error'));
    box.appendChild(h('strong', null, summary.message));
    if (summary.failed.length > 0) {
      const list = h('ul');
      for (const failure of summary.failed) list.appendChild(h('li', null, failure.name + ': ' + failure.reason));
      box.appendChild(list);
    }
    el.bulkResult.replaceChildren(box);
  }

  async function deleteSelected() {
    if (state.busy) return;
    const chosen = visibleSelected();
    if (chosen.length === 0) return;
    hideConfirm();
    setBusy(true);
    try {
      const outcomes = await L.deleteAll(chosen, (item) => request('DELETE', '/items/' + item.id));
      const summary = L.summarizeDeletes(outcomes);
      renderResult(summary);
      Shell.toast(summary.message, summary.tone);
      state.selected = [];
    } finally {
      // Always refresh, also after a failure: a 404 usually means the list was out of date.
      await loadItems();
      setBusy(false);
    }
  }

  // ---------- Status chips and filters ----------
  // Each chip shows how many of the listed items (after the other filters and the name search) have
  // that status, so "Dirty 3" is true before it is clicked.
  function updateChipCounts() {
    const search = el.search.value;
    for (const chip of el.statusFilters.querySelectorAll('[data-status]')) {
      if (!chip.dataset.label) chip.dataset.label = chip.textContent.trim();
      const total = state.items.filter((i) => L.matchesFilters(i, { status: chip.dataset.status, search })).length;
      const badge = h('span', 'count-badge num', String(total));
      chip.replaceChildren(document.createTextNode(chip.dataset.label), badge);
    }
  }

  function updateActiveChip() {
    for (const chip of el.statusFilters.querySelectorAll('[data-status]')) {
      const active = chip.dataset.status === state.status;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
  }

  el.form.addEventListener('submit', submitAdd);
  el.editForm.addEventListener('submit', submitEdit);
  el.editCancel.addEventListener('click', requestCloseEdit);
  el.editDialog.addEventListener('close', () => {
    hideDiscard();
    state.editing = null;
  });
  // A click on the dimmed area around the pop-up asks to close it, like Escape and Cancel do.
  el.editDialog.addEventListener('click', (event) => {
    if (event.target === el.editDialog) requestCloseEdit();
  });
  // Escape: ask first; Escape while the discard question shows means "keep editing". It is handled
  // on keydown, before the dialog turns it into a "cancel" event: Chrome stops letting a page
  // cancel that event when Escape is pressed again without a click in between, and the pop-up would
  // then close and lose the changes.
  function onEscape() {
    if (!el.discardBar.hidden) {
      hideDiscard();
      el.editName.focus();
      return;
    }
    requestCloseEdit();
  }
  el.editDialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onEscape();
  });
  // Fallback for any other way the browser asks to close the dialog.
  el.editDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    onEscape();
  });
  el.keepEditing.addEventListener('click', () => {
    hideDiscard();
    el.editName.focus();
  });
  el.discard.addEventListener('click', closeEdit);
  el.selectMode.addEventListener('click', () => setSelectMode(!state.selectMode));
  el.selectAll.addEventListener('click', () => {
    const all = visibleItems().map((i) => i.id);
    state.selected = visibleSelected().length === all.length ? [] : all;
    hideConfirm();
    renderItems();
    renderBulkBar();
  });
  el.deleteSelected.addEventListener('click', () => {
    const count = visibleSelected().length;
    if (count === 0) return;
    el.confirmText.textContent = L.confirmText(count);
    el.confirmBar.hidden = false;
    el.bulkResult.replaceChildren();
  });
  el.keep.addEventListener('click', hideConfirm);
  el.confirmDelete.addEventListener('click', deleteSelected);

  el.statusFilters.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-status]');
    if (!chip) return;
    state.status = chip.dataset.status;
    clearSelection();
    updateActiveChip();
    renderItems();
    renderBulkBar();
  });

  // Every filter applies at once: category and season on change, color while typing (after a
  // 300ms pause, so a word is not sent letter by letter).
  function applyServerFilters() {
    clearSelection();
    renderBulkBar();
    loadItems();
  }
  let colorTimer = null;
  el.filterCategory.addEventListener('change', applyServerFilters);
  el.filterSeason.addEventListener('change', applyServerFilters);
  el.filterColor.addEventListener('input', () => {
    clearTimeout(colorTimer);
    colorTimer = setTimeout(applyServerFilters, 300);
  });
  // Clears every filter, the status chip and the name search, and reloads.
  function clearAllFilters() {
    clearTimeout(colorTimer);
    el.filterCategory.value = '';
    el.filterColor.value = '';
    el.filterSeason.value = '';
    el.search.value = '';
    state.status = '';
    updateActiveChip();
    applyServerFilters();
  }
  byId('clearFilters').addEventListener('click', clearAllFilters);

  // The name search works in the page, as you type; like the other filters it clears the selection.
  el.search.addEventListener('input', () => {
    clearSelection();
    renderItems();
    renderBulkBar();
  });

  // ---------- Photo link check (add form and edit pop-up) ----------
  // As the link is typed: an https link shows a small preview, anything else a hint. Saving still
  // goes through the server's check. The preview is built with createElement, never HTML.
  function updatePhotoCheck(input, box) {
    const value = input.value.trim();
    box.replaceChildren();
    box.hidden = !value;
    if (!value) return;
    const url = L.safePhotoUrl(value);
    if (!url) {
      box.appendChild(h('p', 'field-hint', 'Photo link must start with https://'));
      return;
    }
    const preview = h('img', 'photo-preview');
    preview.alt = 'Preview of the photo';
    preview.referrerPolicy = 'no-referrer';
    const fail = () => box.replaceChildren(h('p', 'field-hint', "This link doesn't show a picture."));
    preview.addEventListener('error', fail);
    preview.addEventListener('load', () => {
      if (preview.naturalWidth === 0) fail();
    });
    preview.src = url;
    box.appendChild(preview);
  }
  el.photoUrl.addEventListener('input', () => updatePhotoCheck(el.photoUrl, el.photoCheck));
  el.editPhotoUrl.addEventListener('input', () => updatePhotoCheck(el.editPhotoUrl, el.editPhotoCheck));

  updateActiveChip();
  loadItems();
})();
