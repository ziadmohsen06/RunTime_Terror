// Closet page rules that need no browser: the fixed lists, edit requests, selection, delete
// summaries and error messages. items.js uses these; the unit tests run this file on its own.
// The server is always the authority. These rules only decide what the page shows and sends.
(function () {
  const CATEGORIES = ['Tops', 'Bottoms', 'Jackets', 'Shoes'];
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter', 'All Season'];
  const EDITABLE = ['name', 'category', 'color', 'season', 'fabric', 'photoUrl'];

  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);

  // The fixed categories, plus the item's own category when it is an older free-text one
  // (so editing an old item does not silently change its category).
  function categoryOptions(current) {
    const value = String(current || '').trim();
    const known = CATEGORIES.some((c) => c.toLowerCase() === value.toLowerCase());
    return value && !known ? CATEGORIES.concat(value) : CATEGORIES.slice();
  }

  // Only the fields the person changed, trimmed. photoUrl '' means "remove the photo".
  function buildPatch(item, form) {
    const patch = {};
    for (const field of EDITABLE) {
      if (form[field] === undefined) continue;
      const next = String(form[field]).trim();
      const before = String(item[field] === undefined || item[field] === null ? '' : item[field]);
      if (next !== before) patch[field] = next;
    }
    return patch;
  }

  // Color and fabric decide which laundry load an item may join, so the server only lets them
  // change while the item is clean or dirty. The page just disables the inputs it would refuse.
  function colorFabricLocked(status) {
    return status !== 'clean' && status !== 'dirty';
  }

  // Item photos come from users: only http and https addresses are ever shown.
  function safePhotoUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(String(value));
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch (error) {
      return null;
    }
  }

  // Photo cards first (in their own order), then the text-only cards. Photo cards span 3 of the
  // grid's 6 units and text-only cards 2, so two or three of them fill a row. One case would leave
  // a one-unit hole in the middle of the grid: an odd last photo card with text-only cards after it
  // (3 + 2 = 5 of 6). That card takes the full row instead.
  // hasPhoto(item) says whether the item has a photo that can be shown.
  function layoutItems(items, hasPhoto) {
    const withPhoto = items.filter((item) => hasPhoto(item));
    const without = items.filter((item) => !hasPhoto(item));
    const widenLast = withPhoto.length % 2 === 1 && without.length > 0;
    const wide = withPhoto.map((item, index) => ({
      item,
      photo: true,
      span: widenLast && index === withPhoto.length - 1 ? 6 : 3,
    }));
    return wide.concat(without.map((item) => ({ item, photo: false, span: 2 })));
  }

  function toggleSelection(selected, id) {
    return selected.includes(id) ? selected.filter((x) => x !== id) : selected.concat(id);
  }

  function selectedText(count) {
    return count === 0 ? 'No items selected' : plural(count, 'item', 'items') + ' selected';
  }

  function confirmText(count) {
    return (
      'Delete ' + plural(count, 'item', 'items') + '? ' +
      (count === 1 ? 'It is' : 'They are') +
      ' also removed from outfits, wear logs and laundry loads. This cannot be undone.'
    );
  }

  function sentence(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
  }

  // The API answers { error: { message } }. People never see that JSON: every status becomes a
  // plain sentence.
  function describeError(status, serverMessage) {
    if (!status) return 'Could not reach the server. Check your connection and try again.';
    switch (status) {
      case 400:
        return sentence(serverMessage) || 'Please check the item information and try again.';
      case 401:
        return 'Your session has expired. Sending you to the login page...';
      case 404:
        return 'That item no longer exists. The list was refreshed.';
      case 409:
        return sentence(serverMessage) || 'That change is not allowed right now.';
      default:
        return 'Something went wrong on the server (error ' + status + '). Please try again.';
    }
  }

  // Deletes one item after another (never in parallel). A failure does not stop the rest.
  // remove(item) must resolve on success or reject with { status, serverMessage }.
  async function deleteAll(items, remove) {
    const outcomes = [];
    for (const item of items) {
      try {
        await remove(item);
        outcomes.push({ item, ok: true });
      } catch (error) {
        outcomes.push({ item, ok: false, status: (error && error.status) || 0, serverMessage: (error && error.serverMessage) || '' });
      }
    }
    return outcomes;
  }

  function summarizeDeletes(outcomes) {
    const failed = outcomes
      .filter((o) => !o.ok)
      .map((o) => ({ name: o.item.name, reason: describeError(o.status, o.serverMessage) }));
    const deleted = outcomes.length - failed.length;
    if (failed.length === 0) {
      return { tone: 'success', message: 'Deleted ' + plural(deleted, 'item', 'items') + '.', deleted, failed };
    }
    const message =
      deleted === 0
        ? 'No items were deleted. ' + failed.length + ' failed.'
        : 'Deleted ' + deleted + ' of ' + outcomes.length + ' items. ' + failed.length + ' failed.';
    return { tone: 'error', message, deleted, failed };
  }

  window.ItemsLogic = {
    CATEGORIES,
    SEASONS,
    categoryOptions,
    buildPatch,
    colorFabricLocked,
    safePhotoUrl,
    layoutItems,
    toggleSelection,
    selectedText,
    confirmText,
    describeError,
    deleteAll,
    summarizeDeletes,
  };
})();
