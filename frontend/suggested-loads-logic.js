// Suggested loads (smart wash scheduling): the rules that need no browser.
// laundry.js uses these to draw the cards; the unit tests run this file on its own.
// The server stays the authority: every suggestion is created through the normal create-load
// endpoint, so a suggestion that went stale is refused there with a plain message.
// Load this file after laundry-logic.js (it reuses describeError).
(function () {
  const EMPTY_MESSAGE = 'Nothing to wash. Mark items dirty first.';

  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);

  function details(item) {
    return [item.category, item.color, item.fabric].filter(Boolean).join(' · ');
  }

  // Everything one suggestion card shows, as plain data.
  function viewModel(suggestion) {
    const ironing = new Set(suggestion.needsIroning || []);
    const count = ironing.size;
    return {
      title: suggestion.label,
      countText: plural(suggestion.items.length, 'item', 'items'),
      ironingNote: count === 0 ? null : plural(count, 'item', 'items') + ' will need ironing afterwards',
      items: suggestion.items.map((item) => ({
        id: item.id,
        name: item.name,
        details: details(item),
        status: item.status,
        needsIroning: ironing.has(item.id),
      })),
    };
  }

  function showCreateAll(suggestions) {
    return suggestions.length > 1;
  }

  // The body for the existing POST /laundry/loads. A copy, so the suggestion is never changed.
  function buildCreateRequest(suggestion) {
    return { itemIds: suggestion.itemIds.slice() };
  }

  // A failed create becomes a plain sentence (never raw JSON), using the page's shared wording.
  function describeFailure(status, serverMessage) {
    return window.LaundryLogic.describeError(status, serverMessage, 'suggestedLoad');
  }

  // "Create all": one load after another (never in parallel). A failure does not stop the rest.
  // create(suggestion) must resolve on success or reject with { status, serverMessage }.
  async function createAll(suggestions, create) {
    const outcomes = [];
    for (const suggestion of suggestions) {
      try {
        const load = await create(suggestion);
        outcomes.push({ suggestion, ok: true, load });
      } catch (error) {
        outcomes.push({
          suggestion,
          ok: false,
          status: (error && error.status) || 0,
          serverMessage: (error && error.serverMessage) || '',
        });
      }
    }
    return outcomes;
  }

  // What to tell the person after "Create all": counts, a tone, and every failed load with its
  // items and the reason.
  function summarize(outcomes) {
    const failed = outcomes
      .filter((o) => !o.ok)
      .map((o) => ({
        label: o.suggestion.label,
        itemNames: o.suggestion.items.map((i) => i.name),
        reason: describeFailure(o.status, o.serverMessage),
      }));
    const created = outcomes.length - failed.length;
    if (failed.length === 0) {
      return { tone: 'success', message: 'Created ' + plural(created, 'load', 'loads') + '.', created, failed };
    }
    const message =
      created === 0
        ? 'No loads were created. ' + failed.length + ' failed.'
        : 'Created ' + created + ' of ' + outcomes.length + ' loads. ' + failed.length + ' failed.';
    return { tone: 'error', message, created, failed };
  }

  function failureLine(failure) {
    return failure.label + ' (' + failure.itemNames.join(', ') + '): ' + failure.reason;
  }

  window.SuggestedLoadsLogic = {
    EMPTY_MESSAGE,
    viewModel,
    showCreateAll,
    buildCreateRequest,
    describeFailure,
    createAll,
    summarize,
    failureLine,
  };
})();
