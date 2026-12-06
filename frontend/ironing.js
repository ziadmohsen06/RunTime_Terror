// Ironing page: shows the queue and marks items as ironed. The rules (how a task is shown, labels,
// error messages) live in ironing-logic.js, which has its own unit tests. Every call to the API goes
// through authFetch, so the token is sent and a 401 sends the person to the login page.
(function () {
  const logic = window.IroningLogic;
  const byId = (id) => document.getElementById(id);

  const queue = byId('queue');
  const count = byId('queueCount');
  const state = byId('queueState');
  const notice = byId('notice');
  const refreshButton = byId('refreshButton');

  let loading = false;

  // Server text and item names are always put in with textContent, never as HTML.
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // ---------- Messages and states ----------
  function showNotice(text) {
    notice.textContent = text;
    notice.hidden = !text;
  }

  // The line drawing for the empty state: an iron on its heel plate. Built with the DOM, like every icon.
  function ironIllustration() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ['M5 37h38l-7-12a5 5 0 0 0-4.3-2.5H14c-5 0-8.600 6-9 14.500z', 'M14 22.500c0-6 3-9.500 8-9.500h5c4 0 6 2.500 6 6.500', 'M16 31h8']) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function heatDots(count) {
    const dots = element('span', '', 'heat-dots');
    dots.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 3; i++) dots.append(element('span', '', i <= count ? 'is-on' : ''));
    return dots;
  }

  // An empty queue is not a dead end: say what happened, where items come from, and how the settings work.
  function emptyPanel() {
    const panel = element('div', '', 'empty-panel');
    const badge = element('div', '', 'empty-art');
    badge.append(ironIllustration());

    const link = element('a', 'Go to Laundry', 'btn btn-secondary');
    link.href = 'laundry.html';

    const guide = element('ul', '', 'heat-guide');
    guide.setAttribute('aria-label', 'Iron settings');
    for (const setting of logic.heatGuide()) {
      const entry = element('li', '', 'heat-guide-item');
      entry.append(heatDots(setting.dots), element('strong', setting.label), element('span', setting.range, 'heat-range'));
      guide.append(entry);
    }

    panel.append(badge, element('h3', logic.EMPTY_TITLE), element('p', logic.EMPTY_BODY, 'muted'), link, guide);
    return panel;
  }

  // kind: 'loading' | 'empty' | null (hide)
  function setState(kind, text) {
    state.replaceChildren();
    state.hidden = !kind;
    if (!kind) return;
    if (kind === 'empty') {
      state.append(emptyPanel());
      return;
    }
    state.append(element('span', '', 'spinner'), document.createTextNode(text));
  }

  function failure(status, serverMessage) {
    const error = new Error(serverMessage || 'Request failed');
    error.status = status;
    error.serverMessage = serverMessage || '';
    return error;
  }

  // Throws a failure that carries the status and the server sentence when the call did not work.
  async function call(url, options) {
    let response;
    try {
      response = await authFetch(url, options);
    } catch (networkError) {
      throw failure(0, '');
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw failure(response.status, body.error && body.error.message);
    }
    return response.json();
  }

  // ---------- Queue ----------
  // The item's photo, or the icon tile when there is none or it is broken.
  function thumb(view) {
    const box = element('div', '', 'iron-thumb');
    const useTile = () => box.replaceChildren(window.ItemPhoto.tile(view.category, 'iron-tile'));
    const picture = window.ItemPhoto.image({
      url: view.photoUrl,
      alt: view.name,
      lazy: true,
      onBroken: useTile,
    });
    if (picture) box.append(picture);
    else useTile();
    return box;
  }

  function taskRow(view, status) {
    const row = element('article', '', 'iron-row');

    const body = element('div', '', 'iron-body');
    const name = element('div', '', 'iron-name');
    name.append(element('h4', view.name), Shell.statusChip(status));
    const notes = element('ul', '', 'iron-notes');
    for (const note of view.notes) notes.append(element('li', note, 'iron-note'));
    body.append(name, element('p', view.details, 'iron-details'), notes);

    const button = element('button', 'Mark as ironed', 'btn');
    button.type = 'button';
    button.addEventListener('click', () => markIroned(view, row, button));

    row.append(thumb(view), body, element('span', view.temperature, 'iron-temp'), button);
    return row;
  }

  function heatGroup(group, statusById) {
    const section = element('section', '', 'card static heat-group');
    section.setAttribute('aria-label', group.label);

    const head = element('div', '', 'heat-head');
    head.append(heatDots(group.dots), element('h3', group.label), element('p', group.range, 'heat-range'), element('span', group.countLabel, 'heat-count'));

    section.append(head, ...group.tasks.map((view) => taskRow(view, statusById.get(view.id))));
    return section;
  }

  function render(tasks) {
    const statusById = new Map(tasks.map((task) => [task.item.id, task.item.status]));
    queue.replaceChildren(...logic.groupByHeat(tasks).map((group) => heatGroup(group, statusById)));
    count.textContent = String(tasks.length);
    count.setAttribute('aria-label', logic.queueSummary(tasks.length));
    byId('ironTip').hidden = tasks.length === 0; // the tip is about the order of work, so it waits for work
    setState(tasks.length === 0 ? 'empty' : null, logic.EMPTY_MESSAGE);
  }

  // Loading never clears a message that was just shown (for example after a 409), so a message
  // is only cleared when the person starts a new action.
  async function loadQueue() {
    if (loading) return;
    loading = true;
    refreshButton.disabled = true;
    if (queue.children.length === 0) setState('loading', 'Loading your ironing list...');
    try {
      render(await call('/ironing'));
    } catch (error) {
      showNotice(logic.describeError(error.status || 0, error.serverMessage, 'load'));
      if (queue.children.length === 0) setState(null);
    } finally {
      loading = false;
      refreshButton.disabled = false;
    }
  }

  async function markIroned(view, row, button) {
    button.disabled = true;
    button.textContent = 'Marking...';
    showNotice('');
    try {
      await call(`/ironing/items/${view.id}/ironed`, { method: 'POST' });
      Shell.toast(logic.ironedMessage(view.name), 'success');
      row.classList.add('is-leaving');
      await new Promise((resolve) => setTimeout(resolve, 160));
      await loadQueue();
    } catch (error) {
      const status = error.status || 0;
      showNotice(logic.describeError(status, error.serverMessage, 'mark'));
      if (logic.refreshAfter(status)) {
        await loadQueue();
      } else {
        button.disabled = false;
        button.textContent = 'Mark as ironed';
      }
    }
  }

  refreshButton.addEventListener('click', () => {
    showNotice('');
    loadQueue();
  });

  loadQueue();
})();
