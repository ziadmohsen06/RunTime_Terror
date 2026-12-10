// Outfits page rules that need no browser: which rules are weak, the sentence that says why an item
// pulls a score down, and when a highlight clears. outfits.js uses these; the unit tests run this file
// on its own. The server decides which items are weak (weakItemIds / weakPairs); this only words it.
(function () {
  function capitalize(word) {
    const text = String(word || '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Every rule tied for the lowest score below 100, in the server's order. Nothing when all are 100%.
  function weakParts(breakdown) {
    const parts = Array.isArray(breakdown) ? breakdown : [];
    if (parts.length === 0) return [];
    const lowest = Math.min(...parts.map((part) => part.score));
    return lowest < 100 ? parts.filter((part) => part.score === lowest) : [];
  }

  function summaryLine(parts) {
    const names = parts.map((part) => capitalize(part.rule) + ' ' + part.score + '%');
    return 'Weakest: ' + names.join(' and ') + '. The highlighted items pull it down.';
  }

  function listInWords(names) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  // One short sentence: the rule, then why this item is a problem for it.
  function reasonFor(part, item, items, context) {
    switch (part.rule) {
      case 'season':
        return 'Season: ' + capitalize(item.season) + ' piece';
      case 'occasion':
        return 'Occasion: not a ' + context.occasion + ' piece';
      case 'color': {
        const others = (part.weakPairs || [])
          .filter((pair) => pair.includes(item.id))
          .map((pair) => items.find((other) => other.id === (pair[0] === item.id ? pair[1] : pair[0])))
          .filter(Boolean)
          .map((other) => other.name);
        return 'Color: clashes with ' + (others.length ? listInWords(others) : 'the others');
      }
      default:
        return capitalize(part.rule) + ': pulls this score down';
    }
  }

  // The items to mark, each with one reason per weak rule that names it. Ordered like the outfit.
  function highlightsFor(breakdown, items, context) {
    const parts = weakParts(breakdown);
    return items
      .map((item) => ({
        itemId: item.id,
        reasons: parts
          .filter((part) => (part.weakItemIds || []).includes(item.id))
          .map((part) => reasonFor(part, item, items, context)),
      }))
      .filter((highlight) => highlight.reasons.length > 0);
  }

  // Items that are not in the picker (for example no longer clean) are skipped quietly.
  function onlyInPicker(highlights, pickerIds) {
    return highlights.filter((highlight) => pickerIds.includes(highlight.itemId));
  }

  // What is still highlighted after something happens. Everything clears on dismiss, a new
  // "Change items", saving, or a new occasion or season; unticking clears just that item.
  function afterEvent(highlights, event) {
    switch (event.type) {
      case 'dismiss':
      case 'change-items':
      case 'save':
      case 'occasion-change':
      case 'season-change':
        return [];
      case 'untick':
        return highlights.filter((highlight) => highlight.itemId !== event.itemId);
      default:
        return highlights;
    }
  }

  window.OutfitsLogic = { weakParts, summaryLine, reasonFor, highlightsFor, onlyInPicker, afterEvent };
})();
