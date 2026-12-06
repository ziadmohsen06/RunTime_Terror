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
    for (const d of ['M5 37h38l-7-12a5 5 0 0 0-4.3-2.5H14c-5 0-8.6 6-9 14.5z', 'M14 22.5c0-6 3-9.5 8-9.5h5c4 0 6 2.5 6 6.5', 'M16 31h8']) {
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
  function taskCard(task) {
    const view = logic.describeTask(task);
    const card = element('article', '', 'card iron-card');

    const head = element('div', '', 'iron-card-head');
    head.append(element('h3', view.name), Shell.statusChip(task.item.status));

    const heat = element('div', '', 'iron-heat');
    heat.append(element('span', view.temperature, 'iron-temp'), element('span', view.heat, 'iron-level'));

    const notes = element('ul', '', 'iron-notes');
    for (const note of view.notes) notes.append(element('li', note, 'iron-note'));

    const button = element('button', 'Mark as ironed', 'btn');
    button.type = 'button';
    button.addEventListener('click', () => markIroned(view, card, button));

    card.append(head, element('p', view.details, 'iron-details'), heat, notes, button);
    return card;
  }

  function render(tasks) {
    queue.replaceChildren(...tasks.map(taskCard));
    count.textContent = String(tasks.length);
    count.setAttribute('aria-label', logic.queueSummary(tasks.length));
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

  async function markIroned(view, card, button) {
    button.disabled = true;
    button.textContent = 'Marking...';
    showNotice('');
    try {
      await call(`/ironing/items/${view.id}/ironed`, { method: 'POST' });
      Shell.toast(logic.ironedMessage(view.name), 'success');
      card.classList.add('is-leaving');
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
