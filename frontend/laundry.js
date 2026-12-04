// Laundry page: mark items dirty, create loads, follow each load through its stages.
// Every API call goes through authFetch (adds the token, sends a 401 back to the login page).
// The rules that need no browser (stage order, labels, error messages) live in laundry-logic.js.
// Item names come from users, so the page only ever sets textContent, never innerHTML.
(function () {
  const L = window.LaundryLogic;
  const S = window.SuggestedLoadsLogic;

  const el = {
    cleanItems: document.getElementById('cleanItems'),
    dirtyItems: document.getElementById('dirtyItems'),
    createLoadButton: document.getElementById('createLoadButton'),
    loads: document.getElementById('loads'),
    suggestedLoads: document.getElementById('suggestedLoads'),
    createAllButton: document.getElementById('createAllButton'),
  };

  // What the page shows: everything comes from the server, apart from the selection.
  const data = { items: [], dirty: [], loads: [], selected: new Set(), suggestions: [], suggestionsError: null, summary: null, showEarlier: false };
  let cycleLoadId = null; // the load whose cycle is running; while set, every load action is disabled
  let suggestBusy = false; // one suggestion request at a time, so nothing is sent twice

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

  function button(label, className, onClick) {
    const node = h('button', className, label);
    node.type = 'button';
    node.addEventListener('click', () => onClick(node));
    return node;
  }

  // Disables a button while its request is running, so a double click cannot send it twice.
  async function withBusy(node, work) {
    const label = node.textContent;
    node.disabled = true;
    node.textContent = 'Working...';
    try {
      return await work();
    } finally {
      node.disabled = false;
      node.textContent = label;
    }
  }

  function details(item) {
    return [item.category, item.color, item.fabric].filter(Boolean).join(' · ');
  }

  // ---------- Loading and errors ----------
  // A failed action shows one clear message. The page is then refreshed, because a 404 or 409
  // usually means what the person saw was out of date.
  async function perform(action, work) {
    try {
      await work();
    } catch (error) {
      Shell.toast(L.describeError(error.status || 0, error.serverMessage, action), 'error');
    }
    await refresh();
  }

  function showLoadFailure(error) {
    const box = h('div', 'notice notice-error');
    box.setAttribute('role', 'alert');
    box.appendChild(document.createTextNode(L.describeError(error.status || 0, error.serverMessage, 'load') + ' '));
    box.appendChild(button('Retry', 'btn btn-secondary', () => load()));
    for (const target of [el.cleanItems, el.dirtyItems, el.loads, el.suggestedLoads]) target.replaceChildren();
    el.createAllButton.hidden = true;
    el.cleanItems.appendChild(box);
  }

  async function refresh() {
    try {
      const [items, dirty, loads, suggestions] = await Promise.all([
        request('GET', '/items'),
        request('GET', '/laundry/dirty-items'),
        request('GET', '/laundry/loads'),
        // A failing suggestions request must not hide the rest of the page.
        request('GET', '/laundry/suggested-loads').catch((error) => ({ failed: error })),
      ]);
      data.suggestions = Array.isArray(suggestions) ? suggestions : [];
      data.suggestionsError = Array.isArray(suggestions) ? null : suggestions.failed;
      data.items = items;
      data.dirty = dirty;
      data.loads = loads;
      // Forget a selected item that is no longer dirty (someone else put it in a load).
      const stillDirty = new Set(dirty.map((item) => item.id));
      for (const id of Array.from(data.selected)) if (!stillDirty.has(id)) data.selected.delete(id);
      render();
    } catch (error) {
      showLoadFailure(error);
    }
  }

  function load() {
    for (const target of [el.cleanItems, el.dirtyItems, el.loads, el.suggestedLoads]) target.replaceChildren(stateBox('Loading...', true));
    return refresh();
  }

  // ---------- Actions ----------
  function markDirty(item, node) {
    return withBusy(node, () =>
      perform('markDirty', async () => {
        await request('POST', '/laundry/items/' + item.id + '/dirty');
        Shell.toast('Marked "' + item.name + '" as dirty.', 'success');
      })
    );
  }

  function createLoad(node) {
    const itemIds = Array.from(data.selected);
    return withBusy(node, () =>
      perform('createLoad', async () => {
        const created = await request('POST', '/laundry/loads', { itemIds });
        data.selected.clear(); // only after success, so a rejected selection can be adjusted
        Shell.toast('Load #' + created.id + ' created.', 'success');
      })
    );
  }

  // Suggested loads. Each load is created through the normal POST /laundry/loads, so the server
  // checks it like any other load. While any of these requests runs, every suggestion button is
  // disabled. Afterwards the page always refreshes (also after a failure).
  async function runSuggested(clicked, work) {
    if (suggestBusy) return;
    suggestBusy = true;
    data.summary = null;
    setSuggestButtons(clicked);
    try {
      await work();
    } finally {
      try {
        await refresh();
      } finally {
        suggestBusy = false;
        renderSuggestions();
      }
    }
  }

  function createSuggested(suggestion, node) {
    return runSuggested(node, async () => {
      try {
        const created = await request('POST', '/laundry/loads', S.buildCreateRequest(suggestion));
        Shell.toast('Load #' + created.id + ' created (' + suggestion.label + ').', 'success');
      } catch (error) {
        Shell.toast(S.describeFailure(error.status || 0, error.serverMessage), 'error');
      }
    });
  }

  function createAllSuggested(node) {
    const suggestions = data.suggestions.slice();
    return runSuggested(node, async () => {
      const outcomes = await S.createAll(suggestions, (suggestion) =>
        request('POST', '/laundry/loads', S.buildCreateRequest(suggestion))
      );
      data.summary = S.summarize(outcomes);
      Shell.toast(data.summary.message, data.summary.tone);
    });
  }

  function setSuggestButtons(clicked) {
    for (const node of [el.createAllButton, ...el.suggestedLoads.querySelectorAll('button')]) {
      node.disabled = suggestBusy;
      if (suggestBusy && node === clicked) node.textContent = 'Working...';
    }
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // One press runs every remaining phase (washing, drying, finish) with a short pause between them.
  // Each phase is its own server step, so stopping midway leaves the load consistent in its last stage.
  async function runCycle(loadItem) {
    if (cycleLoadId !== null) return;
    cycleLoadId = loadItem.id;
    render();
    let stage = loadItem.stage;
    try {
      while (stage !== 'done') {
        const updated = await request('POST', '/laundry/loads/' + loadItem.id + '/advance');
        stage = updated.stage;
        data.loads = data.loads.map((l) => (l.id === updated.id ? updated : l));
        render();
        if (stage !== 'done') await sleep(L.CYCLE_STEP_MS);
      }
      cycleLoadId = null;
      await refresh();
      const done = data.loads.find((l) => l.id === loadItem.id);
      const ironing = done ? done.itemIds.filter((id) => data.items.some((i) => i.id === id && String(i.status).toLowerCase() === 'ironing')).length : 0;
      Shell.toast('Load #' + loadItem.id + ' is done.' + (ironing ? ' ' + ironing + (ironing === 1 ? ' item needs' : ' items need') + ' ironing.' : ''), 'success');
    } catch (error) {
      cycleLoadId = null;
      Shell.toast(L.describeError(error.status || 0, error.serverMessage, 'advance') + ' Press Resume cycle to continue.', 'error');
      await refresh();
    }
  }

  function removeItem(loadItem, item, node) {
    return withBusy(node, () =>
      perform('remove', async () => {
        await request('DELETE', '/laundry/loads/' + loadItem.id + '/items/' + item.id);
        Shell.toast('Removed "' + item.name + '" from load #' + loadItem.id + '.', 'success');
      })
    );
  }

  // ---------- Rendering ----------
  function render() {
    renderClean();
    renderSuggestions();
    renderDirty();
    renderLoads();
  }

  function icon(paths) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }
  const ICON_LAYERS = ['M12 3 3 8l9 5 9-5-9-5Z', 'M3 13l9 5 9-5'];
  const ICON_IRON = ['M3 18h18', 'M4 18c0-5 3-9 8-9h2a6 6 0 0 1 6 6v3', 'M9 13h4'];

  function renderSummary() {
    const summary = data.summary;
    const box = h('div', 'notice suggest-summary ' + (summary.tone === 'success' ? 'notice-success' : 'notice-error'));
    box.setAttribute('role', summary.tone === 'success' ? 'status' : 'alert');
    box.appendChild(h('strong', null, summary.message));
    if (summary.failed.length > 0) {
      const list = h('ul');
      for (const failure of summary.failed) list.appendChild(h('li', null, S.failureLine(failure)));
      box.appendChild(list);
    }
    return box;
  }

  function renderSuggestion(suggestion) {
    const view = S.viewModel(suggestion);
    const card = h('article', 'card static suggest-card');
    const head = h('div', 'suggest-title');
    head.append(icon(ICON_LAYERS), h('h3', null, view.title), h('span', 'count-badge', view.countText));
    card.appendChild(head);

    const list = h('ul', 'list');
    for (const item of view.items) {
      const row = h('li', 'list-row');
      const text = h('div', 'grow');
      text.append(h('strong', null, item.name), h('div', 'muted', item.details));
      row.append(text, Shell.statusChip(item.status));
      list.appendChild(row);
    }
    card.appendChild(list);

    if (view.ironingNote) {
      const names = view.items.filter((item) => item.needsIroning).map((item) => item.name).join(', ');
      const note = h('div', 'suggest-note');
      note.append(icon(ICON_IRON), document.createTextNode(view.ironingNote + ': ' + names + '.'));
      card.appendChild(note);
    }

    const footer = h('div', 'load-footer');
    const create = button('Create this load', 'btn', (node) => createSuggested(suggestion, node));
    create.disabled = suggestBusy;
    footer.appendChild(create);
    card.appendChild(footer);
    return card;
  }

  function renderSuggestions() {
    el.createAllButton.hidden = !S.showCreateAll(data.suggestions);
    el.createAllButton.disabled = suggestBusy;
    const parts = [];
    if (data.summary) parts.push(renderSummary());
    if (data.suggestionsError) {
      const box = h('div', 'notice notice-error');
      box.setAttribute('role', 'alert');
      box.appendChild(document.createTextNode(L.describeError(data.suggestionsError.status || 0, data.suggestionsError.serverMessage, 'load') + ' '));
      box.appendChild(button('Retry', 'btn btn-secondary', () => refresh()));
      parts.push(box);
    } else if (data.suggestions.length === 0) {
      parts.push(stateBox(S.EMPTY_MESSAGE, false));
    } else {
      parts.push(...data.suggestions.map(renderSuggestion));
    }
    el.suggestedLoads.replaceChildren(...parts);
  }

  function renderClean() {
    const clean = data.items.filter((item) => String(item.status).toLowerCase() === 'clean');
    if (clean.length === 0) {
      el.cleanItems.replaceChildren(stateBox('No clean items. Add clothes in the Closet.', false));
      return;
    }
    const list = h('ul', 'list');
    for (const item of clean) {
      const row = h('li', 'list-row');
      const text = h('div', 'grow');
      text.append(h('strong', null, item.name), h('div', 'muted', details(item)));
      row.append(text, Shell.statusChip(item.status), button('Mark dirty', 'btn btn-secondary', (node) => markDirty(item, node)));
      list.appendChild(row);
    }
    el.cleanItems.replaceChildren(list);
  }

  function renderDirty() {
    if (data.dirty.length === 0) {
      el.dirtyItems.replaceChildren(stateBox('No dirty items. Mark an item dirty first.', false));
    } else {
      const grid = h('div', 'card-grid');
      for (const item of data.dirty) {
        const picked = data.selected.has(item.id);
        const card = h('button', 'card pick' + (picked ? ' is-selected' : ''));
        card.type = 'button';
        card.setAttribute('aria-pressed', String(picked));
        card.append(h('span', 'pick-title', item.name), h('span', 'meta', details(item)), Shell.statusChip(item.status));
        card.addEventListener('click', () => {
          if (data.selected.has(item.id)) data.selected.delete(item.id);
          else data.selected.add(item.id);
          renderDirty();
        });
        grid.appendChild(card);
      }
      el.dirtyItems.replaceChildren(grid);
    }
    const count = data.selected.size;
    el.createLoadButton.disabled = count === 0;
    el.createLoadButton.textContent = count === 0 ? 'Create load' : 'Create load (' + count + ' selected)';
  }

  function renderTracker(stage) {
    const current = L.stageIndex(stage);
    const tracker = h('ol', 'stage-tracker');
    tracker.setAttribute('aria-label', 'Load stage');
    L.STAGES.forEach((step, index) => {
      const entry = h('li', 'stage');
      if (index < current || stage === 'done') entry.classList.add('is-complete');
      if (index === current && stage !== 'done') entry.classList.add('is-current');
      if (index === current) entry.setAttribute('aria-current', 'step');
      entry.append(h('span', 'dot'), document.createTextNode(step.label));
      tracker.appendChild(entry);
    });
    return tracker;
  }

  const FINISHED_VISIBLE = 3;

  function renderLoads() {
    if (data.loads.length === 0) {
      el.loads.replaceChildren(stateBox('No loads yet. Select dirty items above and create one.', false));
      return;
    }
    const itemById = new Map(data.items.map((item) => [item.id, item]));
    // Active loads always show. Finished loads are history: the latest few show, the rest sit
    // behind a button so the page stays short.
    const sorted = L.sortLoads(data.loads);
    const active = sorted.filter((loadItem) => loadItem.stage !== 'done');
    const finished = sorted.filter((loadItem) => loadItem.stage === 'done');
    const visibleFinished = data.showEarlier ? finished : finished.slice(0, FINISHED_VISIBLE);
    const cards = [...active, ...visibleFinished].map((loadItem) => renderLoad(loadItem, itemById));
    const hidden = finished.length - FINISHED_VISIBLE;
    if (hidden > 0) {
      const label = data.showEarlier ? 'Hide earlier loads' : 'Show ' + hidden + (hidden === 1 ? ' earlier load' : ' earlier loads');
      const toggle = button(label, 'btn btn-secondary earlier-toggle', () => {
        data.showEarlier = !data.showEarlier;
        renderLoads();
      });
      toggle.setAttribute('aria-expanded', String(data.showEarlier));
      cards.push(toggle);
    }
    el.loads.replaceChildren(...cards);
  }

  function renderLoad(loadItem, itemById) {
    const finished = loadItem.stage === 'done';
    const card = h('article', 'card static' + (finished ? ' load-done' : ''));
    const head = h('div', 'load-head');
    head.append(
      h('h3', null, 'Load #' + loadItem.id),
      h('span', 'count-badge', loadItem.colorGroup),
      h('span', 'count-badge', loadItem.fabricGroup),
      h('span', 'muted num', loadItem.itemIds.length + (loadItem.itemIds.length === 1 ? ' item' : ' items'))
    );
    if (finished) head.appendChild(h('span', 'status-chip status-clean load-finished', 'Finished'));
    card.append(head, renderTracker(loadItem.stage));

    const list = h('ul', 'list');
    let needIroning = 0;
    for (const id of loadItem.itemIds) {
      const item = itemById.get(id) || { id, name: 'Item #' + id, status: '' };
      if (!finished && String(item.status).toLowerCase() === 'ironing') needIroning += 1;
      const row = h('li', 'list-row');
      const text = h('div', 'grow');
      text.append(h('strong', null, item.name), h('div', 'muted', details(item)));
      // A finished load is history: the item's current status would only confuse, so it is left out.
      if (finished) row.append(text, h('span', 'muted washed-label', 'Washed'));
      else row.append(text, Shell.statusChip(item.status));
      if (L.canRemoveItems(loadItem.stage)) {
        const remove = button('Remove', 'btn btn-secondary', (node) => removeItem(loadItem, item, node));
        remove.disabled = cycleLoadId !== null;
        row.appendChild(remove);
      }
      list.appendChild(row);
    }
    card.appendChild(list);

    const footer = h('div', 'load-footer');
    const label = L.cycleLabel(loadItem.stage);
    if (label) {
      const running = cycleLoadId === loadItem.id;
      const other = L.runningLoad(data.loads, loadItem.id);
      const blocked = loadItem.stage === 'pending' && other !== null;
      const start = button(running ? 'Running...' : label, 'btn', () => runCycle(loadItem));
      start.disabled = cycleLoadId !== null || blocked;
      footer.appendChild(start);
      if (blocked) footer.appendChild(h('span', 'muted', 'Load #' + other.id + ' is running. You can start this one when it finishes.'));
    } else {
      // A finished load says so with the "Finished" badge in its header; no footer text needed.
    }
    if (needIroning > 0) {
      const note = h('span', 'muted');
      note.append(
        document.createTextNode(needIroning + (needIroning === 1 ? ' item needs' : ' items need') + ' ironing. '),
      );
      const link = h('a', null, 'Open the ironing queue');
      link.href = 'ironing.html';
      note.appendChild(link);
      footer.appendChild(note);
    }
    card.appendChild(footer);
    return card;
  }

  el.createLoadButton.addEventListener('click', () => createLoad(el.createLoadButton));
  el.createAllButton.addEventListener('click', () => createAllSuggested(el.createAllButton));
  load();
})();
