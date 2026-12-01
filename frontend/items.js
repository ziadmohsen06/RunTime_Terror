// Closet page: add, edit and delete items, and filter the list.
// Every API call goes through authFetch (adds the token, sends a 401 back to the login page).
// The rules that need no browser (fixed lists, edit requests, selection, messages) live in
// items-logic.js. Item names come from users, so the page only ever sets textContent.
(function () {
  const L = window.ItemsLogic;
  const byId = (id) => document.getElementById(id);

  const el = {
    form: byId('itemForm'),
    formHeading: byId('formHeading'),
    formMessage: byId('formMessage'),
    addButton: byId('addButton'),
    cancelEdit: byId('cancelEditButton'),
    lockHint: byId('lockHint'),
    name: byId('name'),
    category: byId('category'),
    color: byId('color'),
    season: byId('season'),
    fabric: byId('fabric'),
    photoUrl: byId('photoUrl'),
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

  function showMessage(message, type) {
    el.formMessage.textContent = message;
    el.formMessage.className = type ? 'notice notice-' + type : '';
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
  function photoNode(item) {
    const src = L.safePhotoUrl(item.photoUrl);
    if (!src) return null;
    const image = h('img', 'item-photo');
    image.alt = item.name;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer'; // many image hosts refuse requests that carry another site as referrer
    image.addEventListener('error', () => {
      const missing = h('div', 'photo-missing', 'The photo could not be loaded. Check that the link points straight to an image.');
      image.replaceWith(missing);
    });
    image.src = src;
    return image;
  }

  function createItemCard(item) {
    const card = h('article', 'card item-card');
    const photo = photoNode(item);
    if (photo) card.appendChild(photo);

    const details = h('p', 'muted', item.category + ' · ' + item.color);
    card.append(
      h('h3', null, item.name),
      Shell.statusChip(item.status),
      details,
      h('p', null, 'Season: ' + item.season),
      h('p', null, 'Fabric: ' + item.fabric)
    );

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

  function visibleItems() {
    if (state.status === 'in_laundry') return state.items.filter((i) => ['in_laundry', 'washing', 'drying'].includes(i.status));
    return state.status ? state.items.filter((i) => i.status === state.status) : state.items;
  }

  function renderItems() {
    const items = visibleItems();
    el.count.textContent = items.length + ' item(s) found';
    if (items.length === 0) {
      showState('No items found. Try changing your filters or adding an item.', false);
      return;
    }
    el.list.replaceChildren(...items.map(createItemCard));
  }

  async function loadItems() {
    el.count.textContent = 'Loading items...';
    showState('Loading your closet...', true);

    const params = new URLSearchParams();
    const category = el.filterCategory.value;
    const color = el.filterColor.value.trim();
    const season = el.filterSeason.value;
    if (category) params.set('category', category);
    if (color) params.set('color', color);
    if (season) params.set('season', season);

    try {
      state.items = await request('GET', '/items?' + params.toString());
      // Forget a selected item that is no longer in the list.
      const present = new Set(state.items.map((i) => i.id));
      state.selected = state.selected.filter((id) => present.has(id));
      renderItems();
      renderBulkBar();
    } catch (error) {
      el.count.textContent = 'Could not load items.';
      showState(sentence(error), false);
      Shell.toast(sentence(error), 'error');
    }
  }

  el.filterCategory = byId('filterCategory');
  el.filterColor = byId('filterColor');
  el.filterSeason = byId('filterSeason');

  // ---------- Add and edit form ----------
  function setCategoryOptions(current) {
    const options = [h('option', null, 'Choose category')];
    options[0].value = '';
    for (const category of L.categoryOptions(current)) {
      const option = h('option', null, category);
      option.value = category;
      options.push(option);
    }
    el.category.replaceChildren(...options);
  }

  function formValues() {
    return {
      name: el.name.value,
      category: el.category.value,
      color: el.color.value,
      season: el.season.value,
      fabric: el.fabric.value,
      photoUrl: el.photoUrl.value,
    };
  }

  function leaveEdit() {
    state.editing = null;
    el.form.reset();
    setCategoryOptions('');
    el.color.disabled = false;
    el.fabric.disabled = false;
    el.lockHint.hidden = true;
    el.cancelEdit.hidden = true;
    el.formHeading.textContent = 'Add a clothing item';
    el.addButton.textContent = 'Add Item';
    showMessage('');
  }

  function startEdit(item) {
    if (state.selectMode) setSelectMode(false);
    state.editing = item;
    setCategoryOptions(item.category);
    el.name.value = item.name;
    el.category.value = L.categoryOptions(item.category).find((c) => c.toLowerCase() === item.category.toLowerCase());
    el.color.value = item.color;
    el.season.value = item.season;
    el.fabric.value = item.fabric;
    el.photoUrl.value = item.photoUrl || '';
    const locked = L.colorFabricLocked(item.status);
    el.color.disabled = locked;
    el.fabric.disabled = locked;
    el.lockHint.hidden = !locked;
    el.cancelEdit.hidden = false;
    el.formHeading.textContent = 'Edit item';
    el.addButton.textContent = 'Save changes';
    showMessage('');
    el.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.name.focus();
  }

  async function submitForm(event) {
    event.preventDefault();
    if (state.busy) return;
    const editing = state.editing;

    let patch = null;
    if (editing) {
      patch = L.buildPatch(editing, formValues());
      if (Object.keys(patch).length === 0) {
        Shell.toast('Nothing was changed.', 'success');
        leaveEdit();
        return;
      }
    }

    el.addButton.disabled = true;
    showMessage(editing ? 'Saving your changes...' : 'Adding your item...');
    try {
      if (editing) {
        await request('PATCH', '/items/' + editing.id, patch);
        leaveEdit();
        Shell.toast('Item updated.', 'success');
      } else {
        const values = formValues();
        const item = {
          name: values.name.trim(),
          category: values.category,
          color: values.color.trim(),
          season: values.season,
          fabric: values.fabric.trim(),
        };
        if (values.photoUrl.trim()) item.photoUrl = values.photoUrl.trim();
        await request('POST', '/items', item);
        el.form.reset();
        showMessage('Item added successfully!', 'success');
        Shell.toast('Item added successfully!', 'success');
        state.status = '';
        updateActiveChip();
      }
      await loadItems();
    } catch (error) {
      showMessage(sentence(error), 'error');
      Shell.toast(sentence(error), 'error');
      if (editing && error.status === 404) {
        leaveEdit();
        await loadItems();
      }
    } finally {
      el.addButton.disabled = false;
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
    el.bulkBar.hidden = !state.selectMode;
    el.selectedCount.textContent = L.selectedText(state.selected.length);
    el.deleteSelected.disabled = state.busy || state.selected.length === 0;
    el.selectAll.disabled = state.busy;
    el.selectAll.textContent = state.selected.length === visibleItems().length && state.selected.length > 0 ? 'Clear selection' : 'Select all';
    el.confirmDelete.disabled = state.busy;
    el.keep.disabled = state.busy;
    el.selectMode.disabled = state.busy;
  }

  function setSelectMode(on) {
    state.selectMode = on;
    state.selected = [];
    hideConfirm();
    el.selectMode.textContent = on ? 'Done' : 'Edit';
    el.selectMode.setAttribute('aria-pressed', String(on));
    if (on && state.editing) leaveEdit();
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
    const chosen = state.items.filter((item) => state.selected.includes(item.id));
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
  function updateActiveChip() {
    for (const chip of el.statusFilters.querySelectorAll('[data-status]')) {
      const active = chip.dataset.status === state.status;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
  }

  el.form.addEventListener('submit', submitForm);
  el.cancelEdit.addEventListener('click', leaveEdit);
  el.selectMode.addEventListener('click', () => setSelectMode(!state.selectMode));
  el.selectAll.addEventListener('click', () => {
    const all = visibleItems().map((i) => i.id);
    state.selected = state.selected.length === all.length ? [] : all;
    hideConfirm();
    renderItems();
    renderBulkBar();
  });
  el.deleteSelected.addEventListener('click', () => {
    el.confirmText.textContent = L.confirmText(state.selected.length);
    el.confirmBar.hidden = false;
    el.bulkResult.replaceChildren();
  });
  el.keep.addEventListener('click', hideConfirm);
  el.confirmDelete.addEventListener('click', deleteSelected);

  el.statusFilters.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-status]');
    if (!chip) return;
    state.status = chip.dataset.status;
    updateActiveChip();
    renderItems();
    renderBulkBar();
  });
  byId('applyFilters').addEventListener('click', loadItems);
  byId('clearFilters').addEventListener('click', () => {
    el.filterCategory.value = '';
    el.filterColor.value = '';
    el.filterSeason.value = '';
    state.status = '';
    updateActiveChip();
    loadItems();
  });

  updateActiveChip();
  loadItems();
})();
