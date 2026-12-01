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

  // kind: 'loading' | 'empty' | null (hide)
  function setState(kind, text) {
    state.replaceChildren();
    state.hidden = !kind;
    if (!kind) return;
    if (kind === 'loading') state.append(element('span', '', 'spinner'));
    state.append(document.createTextNode(text));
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
