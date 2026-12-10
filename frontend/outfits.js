// Logic for outfits.html: ranked suggestions, the builder and saved outfits on one page.
// Mirrors backend/src/services/outfits/matching/matchingTables.ts (CATEGORY_RULES) for the slot
// headings only. The server is still the one that validates.

const SLOT_LABELS = { top: 'Tops', bottom: 'Bottoms', full: 'Full-body', outerwear: 'Outerwear', shoes: 'Shoes' };
const SLOT_ORDER = ['top', 'bottom', 'full', 'outerwear', 'shoes'];

const CATEGORY_SLOT = {
  top: 'top', 't shirt': 'top', tee: 'top', tshirt: 'top', shirt: 'top', blouse: 'top',
  blouses: 'top', sweater: 'top', jumper: 'top', hoodie: 'top',
  bottom: 'bottom', jeans: 'bottom', trousers: 'bottom', pants: 'bottom', chinos: 'bottom',
  skirt: 'bottom', shorts: 'bottom', sweatpants: 'bottom', joggers: 'bottom', leggings: 'bottom',
  dress: 'full', dresses: 'full', suit: 'full',
  blazer: 'outerwear', jacket: 'outerwear', coat: 'outerwear',
  shoes: 'shoes', sneakers: 'shoes', trainers: 'shoes', 'dress shoes': 'shoes',
  loafers: 'shoes', heels: 'shoes', boots: 'shoes', sandals: 'shoes',
};

function slotOf(category) {
  const key = String(category || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (key in CATEGORY_SLOT) return CATEGORY_SLOT[key];
  const singular = key.replace(/s$/, '');
  return CATEGORY_SLOT[singular];
}

// ---------- Elements and small helpers ----------

const occasionChips = document.getElementById('occasionChips');
const seasonChips = document.getElementById('seasonChips');
const message = document.getElementById('message');
const contextLabel = document.getElementById('contextLabel');
const results = document.getElementById('results');

const form = document.getElementById('outfitForm');
const nameInput = document.getElementById('outfitName');
const occasionSelect = document.getElementById('outfitOccasion');
const seasonSelect = document.getElementById('outfitSeason');
const itemChoices = document.getElementById('itemChoices');
const saveButton = document.getElementById('saveButton');
const pickSummary = document.getElementById('pickSummary');
const formMessage = document.getElementById('formMessage');
const savedOutfits = document.getElementById('savedOutfits');
const buildSection = document.getElementById('sec-build');
const weakNote = document.getElementById('weakNote');
const weakNoteText = document.getElementById('weakNoteText');
const weakDismiss = document.getElementById('weakDismiss');

let occasion = 'casual';
let season = 'summer';

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function showMessage(target, text, type) {
  target.textContent = text;
  target.className = type ? `notice notice-${type}` : '';
}

function emptyState(title, text) {
  const box = textElement('div', '', 'empty-state');
  box.append(textElement('h3', title), textElement('p', text, 'muted'));
  return box;
}

function skeletons() {
  return Array.from({ length: 3 }, () => textElement('div', '', 'skeleton'));
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

async function readResponse(response) {
  let body = {};
  try {
    body = await response.json();
  } catch {
    // The response may not contain JSON.
  }
  if (!response.ok) {
    throw new Error(body.error?.message || 'Something went wrong. Please try again.');
  }
  return body;
}

// ---------- Jump bar ----------

const jumpButtons = [...document.querySelectorAll('[data-jump]')];

function markJump(id) {
  for (const button of jumpButtons) button.setAttribute('aria-current', String(button.dataset.jump === id));
}

for (const button of jumpButtons) {
  button.addEventListener('click', () => {
    markJump(button.dataset.jump);
    document.getElementById(button.dataset.jump).scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

// ---------- Duplicate guard ----------
// Stops the same outfit (same items, occasion and season) being saved twice by accident, such as a
// double click or a chip redraw. It is a guard against slips, not a rule: wearing an outfit again
// belongs in the wear log, not here. The keys are rebuilt from the server list on every load.

const savedKeys = new Set();
const savingKeys = new Set();

function outfitKey(itemIds, outfitOccasion, outfitSeason) {
  const ids = [...itemIds].map(Number).sort((a, b) => a - b).join(',');
  return `${ids}|${outfitOccasion || ''}|${outfitSeason || ''}`;
}

function showSaveState(button, key) {
  if (savedKeys.has(key)) {
    button.disabled = true;
    button.textContent = 'Saved';
  } else if (savingKeys.has(key)) {
    button.disabled = true;
    button.textContent = 'Saving…';
  } else {
    button.disabled = false;
    button.textContent = 'Save this outfit';
  }
}

function refreshSaveButtons() {
  for (const button of results.querySelectorAll('.save-suggestion')) {
    showSaveState(button, button.dataset.key);
  }
}

// ---------- Weak-item highlight ----------
// After "Change items" on a card with a weakest part, the items that pulled that score down are
// marked in the picker with an amber outline, an icon and a short reason. The words come from
// outfits-logic.js; this only draws them. Nothing is re-scored while the items change.

let highlights = [];
let weakSummary = '';

function pickerIds() {
  return [...itemChoices.querySelectorAll('input[type="checkbox"]')].map((box) => Number(box.value));
}

function renderHighlights() {
  for (const label of itemChoices.querySelectorAll('.item-choice.is-weak')) {
    label.classList.remove('is-weak');
    label.querySelector('.weak-reason')?.remove();
    label.querySelector('input').removeAttribute('aria-describedby');
  }
  for (const highlight of highlights) {
    const box = itemChoices.querySelector(`input[type="checkbox"][value="${highlight.itemId}"]`);
    if (!box) continue;
    const label = box.closest('label');
    const reason = document.createElement('span');
    reason.className = 'weak-reason';
    reason.id = `weak-reason-${highlight.itemId}`;
    const icon = textElement('span', '!', 'weak-icon');
    icon.setAttribute('aria-hidden', 'true');
    reason.append(icon, textElement('span', highlight.reasons.join('. ')));
    label.classList.add('is-weak');
    label.querySelector('.grow').append(reason);
    box.setAttribute('aria-describedby', reason.id);
  }
  weakNoteText.textContent = highlights.length ? weakSummary : '';
  weakNote.hidden = highlights.length === 0;
}

function clearHighlights(event) {
  highlights = OutfitsLogic.afterEvent(highlights, event);
  renderHighlights();
}

// ---------- Suggestions ----------

function updateActiveChips() {
  for (const chip of occasionChips.querySelectorAll('[data-occasion]')) {
    chip.classList.toggle('is-active', chip.dataset.occasion === occasion);
    chip.setAttribute('aria-pressed', String(chip.dataset.occasion === occasion));
  }
  for (const chip of seasonChips.querySelectorAll('[data-season]')) {
    chip.classList.toggle('is-active', chip.dataset.season === season);
    chip.setAttribute('aria-pressed', String(chip.dataset.season === season));
  }
  contextLabel.textContent = `${capitalize(occasion)} · ${capitalize(season)}`;
}

function scoreBar(part, isWeakest) {
  const bar = document.createElement('div');
  bar.className = isWeakest ? 'score-bar is-weakest' : 'score-bar';
  const label = textElement('div', '', 'label');
  label.append(textElement('span', capitalize(part.rule)), textElement('span', `${part.score}%`));
  const track = document.createElement('div');
  track.className = 'track';
  const fill = document.createElement('div');
  fill.className = 'fill';
  fill.style.width = `${Math.max(0, Math.min(100, part.score))}%`;
  track.appendChild(fill);
  bar.append(label, track);
  return bar;
}

// The lowest rule score, so a weak color can't hide behind a strong season.
// The first of equal scores wins, which keeps the server's rule order.
// Nothing is flagged when every rule is already at 100%.
function weakestPart(breakdown) {
  const weakest = breakdown.reduce((lowest, part) => (lowest === null || part.score < lowest.score ? part : lowest), null);
  return weakest && weakest.score < 100 ? weakest : null;
}

function piece(item) {
  const row = document.createElement('li');
  row.className = 'piece';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  // The color name is also shown as text, so the dot is decoration only. Unknown names keep the neutral dot.
  if (item.color && window.CSS && CSS.supports('color', item.color)) dot.style.background = item.color;
  row.append(dot, textElement('span', item.name, 'name'), textElement('span', `${item.category} · ${item.color}`, 'meta'));
  return row;
}

async function saveSuggestion(outfit, button, cardMessage) {
  const name = `${capitalize(occasion)} ${season} look`;
  const key = outfitKey(outfit.items.map((item) => item.id), occasion, season);
  if (savedKeys.has(key) || savingKeys.has(key)) return;
  savingKeys.add(key);
  showSaveState(button, key);
  cardMessage.textContent = '';
  cardMessage.className = 'card-message';

  try {
    const saved = await readResponse(
      await authFetch('/outfits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, itemIds: outfit.items.map((item) => item.id), occasion, season }),
      })
    );
    savedKeys.add(key);
    Shell.toast(`Saved "${saved.name || name}".`, 'success');
    loadOutfits();
  } catch (error) {
    // Covers: an item got dirty or went to ironing after the suggestions loaded.
    cardMessage.textContent = error.message;
    cardMessage.className = 'card-message notice notice-error';
  } finally {
    savingKeys.delete(key);
    // The cards may have been redrawn while saving, so update whichever button now shows this outfit.
    refreshSaveButtons();
  }
}

// Loads a suggestion into the builder so a piece can be swapped before saving.
function changeItems(outfit) {
  const wanted = new Set(outfit.items.map((item) => String(item.id)));
  for (const box of itemChoices.querySelectorAll('input[type="checkbox"]')) {
    box.checked = wanted.has(box.value);
  }
  occasionSelect.value = occasion;
  seasonSelect.value = season;
  if (!nameInput.value.trim()) nameInput.value = `${capitalize(occasion)} ${season} look`;
  showMessage(formMessage, '');
  updateSaveButton();

  highlights = OutfitsLogic.afterEvent(highlights, { type: 'change-items' });
  const weakParts = OutfitsLogic.weakParts(outfit.breakdown);
  if (weakParts.length) {
    const marked = OutfitsLogic.highlightsFor(outfit.breakdown, outfit.items, { occasion, season });
    highlights = OutfitsLogic.onlyInPicker(marked, pickerIds());
    weakSummary = OutfitsLogic.summaryLine(weakParts);
  }
  renderHighlights();
  markJump('sec-build');

  buildSection.classList.remove('flash');
  void buildSection.offsetWidth; // restart the highlight if it is already running
  buildSection.classList.add('flash');
  buildSection.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  nameInput.focus({ preventScroll: true });
}

function suggestionCard(outfit, index, all) {
  // Only the first card is the best match when it really beats the second. On a tie it is just first.
  const isClearBest = index === 0 && (all.length === 1 || outfit.totalScore > all[1].totalScore);
  const card = textElement('div', '', isClearBest ? 'card static suggestion is-top' : 'card static suggestion');

  const head = document.createElement('div');
  head.className = 'suggestion-head';
  head.append(textElement('h3', isClearBest ? 'Best match' : `Option ${index + 1}`));
  const weakest = weakestPart(outfit.breakdown);
  if (weakest) {
    head.append(textElement('span', `Weakest: ${capitalize(weakest.rule)} ${weakest.score}%`, 'weakest-badge'));
  }

  const list = document.createElement('ul');
  list.className = 'piece-list';
  list.append(...outfit.items.map(piece));

  const bars = document.createElement('div');
  bars.className = 'score-bars';
  bars.append(...outfit.breakdown.map((part) => scoreBar(part, part === weakest)));

  const cardMessage = textElement('p', '', 'card-message');
  cardMessage.setAttribute('role', 'status');
  cardMessage.setAttribute('aria-live', 'polite');

  const save = textElement('button', 'Save this outfit', 'btn btn-secondary save-suggestion');
  save.type = 'button';
  save.dataset.key = outfitKey(outfit.items.map((item) => item.id), occasion, season);
  showSaveState(save, save.dataset.key);
  save.addEventListener('click', () => saveSuggestion(outfit, save, cardMessage));

  const change = textElement('button', 'Change items', 'btn btn-secondary');
  change.type = 'button';
  change.addEventListener('click', () => changeItems(outfit));

  const actions = document.createElement('div');
  actions.className = 'suggestion-actions';
  actions.append(save, change);

  card.append(head, list, bars, actions, cardMessage);
  return card;
}

let suggestionRun = 0;

async function loadSuggestions() {
  const run = ++suggestionRun;
  showMessage(message, '');
  results.setAttribute('aria-busy', 'true');
  results.replaceChildren(...skeletons());

  const query = new URLSearchParams({ occasion, season });

  try {
    const body = await readResponse(await authFetch(`/outfits/suggestions?${query}`));
    await outfitsReady;
    if (run !== suggestionRun) return; // a newer chip click already took over

    if (body.length === 0) {
      results.replaceChildren(
        emptyState('No outfit yet', 'You need a clean top and bottom, or a clean dress or suit. Wash or iron something in the laundry pages first.')
      );
      return;
    }
    results.replaceChildren(...body.map(suggestionCard));
  } catch (error) {
    // Covers: an unknown occasion or season reaching the API despite the fixed chip set.
    if (run !== suggestionRun) return;
    results.replaceChildren(emptyState('Could not load suggestions', 'Pick an occasion or season again to retry.'));
    showMessage(message, error.message, 'error');
    Shell.toast(error.message, 'error');
  } finally {
    if (run === suggestionRun) results.removeAttribute('aria-busy');
  }
}

occasionChips.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-occasion]');
  if (!chip) return;
  occasion = chip.dataset.occasion;
  clearHighlights({ type: 'occasion-change' });
  updateActiveChips();
  loadSuggestions();
});

seasonChips.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-season]');
  if (!chip) return;
  season = chip.dataset.season;
  clearHighlights({ type: 'season-change' });
  updateActiveChips();
  loadSuggestions();
});

// ---------- Builder ----------

function selectedIds() {
  return [...itemChoices.querySelectorAll('input:checked')].map((box) => Number(box.value));
}

function updateSaveButton() {
  const count = selectedIds().length;
  saveButton.disabled = count === 0;
  pickSummary.textContent = count === 0 ? 'Nothing picked yet' : `${count} item${count === 1 ? '' : 's'} picked`;
}

function itemChoice(item) {
  const label = document.createElement('label');
  label.className = 'item-choice';

  const box = document.createElement('input');
  box.type = 'checkbox';
  box.value = item.id;

  const text = document.createElement('div');
  text.className = 'grow';
  const name = textElement('strong', item.name, 'name');
  name.title = item.name; // the full name when a long one is cut to two lines
  text.append(name, textElement('span', `${item.category} · ${item.color}`, 'meta'));

  label.append(box, text);
  return label;
}

function slotHeading(label, count) {
  const heading = textElement('h3', label);
  heading.append(textElement('span', String(count), 'count-badge'));
  return heading;
}

function slotItems(items) {
  const grid = document.createElement('div');
  grid.className = 'slot-items';
  grid.append(...items.map(itemChoice));
  return grid;
}

async function loadItems() {
  try {
    const items = await readResponse(await authFetch('/items?status=clean'));
    const bySlot = {};
    const leftover = [];
    for (const item of items) {
      const slot = slotOf(item.category);
      if (slot) {
        (bySlot[slot] ||= []).push(item);
      } else {
        leftover.push(item);
      }
    }

    // An outfit needs a top and a bottom (or a full-body piece) and usually shoes, so say so when one is missing.
    const CORE_SLOTS = ['top', 'bottom', 'shoes'];
    const groups = [];
    for (const slot of SLOT_ORDER) {
      if (bySlot[slot]?.length) {
        const group = document.createElement('div');
        group.className = 'slot-group';
        group.append(slotHeading(SLOT_LABELS[slot], bySlot[slot].length), slotItems(bySlot[slot]));
        groups.push(group);
      } else if (items.length > 0 && CORE_SLOTS.includes(slot)) {
        const group = document.createElement('div');
        group.className = 'slot-group';
        group.append(slotHeading(SLOT_LABELS[slot], 0), textElement('p', `No clean ${SLOT_LABELS[slot].toLowerCase()} right now.`, 'muted slot-empty'));
        groups.push(group);
      }
    }
    if (leftover.length) {
      const group = document.createElement('div');
      group.className = 'slot-group';
      group.append(slotHeading('Other', leftover.length), slotItems(leftover));
      groups.push(group);
    }

    itemChoices.replaceChildren(...groups);
    if (items.length === 0) {
      itemChoices.append(emptyState('No clean items yet', 'Add some in My Closet, or finish a laundry load.'));
    }
    updateSaveButton();
    renderHighlights();
  } catch (error) {
    itemChoices.replaceChildren(emptyState('Could not load your items', error.message));
    Shell.toast(error.message, 'error');
  } finally {
    itemChoices.removeAttribute('aria-busy');
  }
}

itemChoices.addEventListener('change', (event) => {
  updateSaveButton();
  if (event.target.checked === false) {
    clearHighlights({ type: 'untick', itemId: Number(event.target.value) });
  }
});

weakDismiss.addEventListener('click', () => {
  clearHighlights({ type: 'dismiss' });
  nameInput.focus({ preventScroll: true });
});
occasionSelect.addEventListener('change', () => clearHighlights({ type: 'occasion-change' }));
seasonSelect.addEventListener('change', () => clearHighlights({ type: 'season-change' }));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage(formMessage, '');
  saveButton.disabled = true;

  try {
    const outfit = await readResponse(
      await authFetch('/outfits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nameInput.value,
          itemIds: selectedIds(),
          occasion: occasionSelect.value || undefined,
          season: seasonSelect.value || undefined,
        }),
      })
    );
    clearHighlights({ type: 'save' });
    showMessage(formMessage, `Saved "${outfit.name}".`, 'success');
    Shell.toast(`Saved "${outfit.name}".`, 'success');
    form.reset();
    // Reloading also clears any item that stopped being clean after the page opened.
    outfitsReady = loadOutfits();
    await Promise.all([loadItems(), outfitsReady]);
    refreshSaveButtons();
  } catch (error) {
    // Covers: a dirty/ironing item slipped in since the page loaded, a blank name,
    // no items chosen, or an item that is no longer yours. The list is not reloaded,
    // so the picks stay and the person can fix the one thing the message names.
    showMessage(formMessage, error.message, 'error');
    updateSaveButton();
  }
});

// ---------- Saved outfits ----------

function outfitCard(outfit) {
  const card = textElement('div', '', 'card static');
  card.append(textElement('h3', outfit.name));

  const tags = [outfit.occasion, outfit.season].filter(Boolean);
  if (tags.length) card.append(textElement('p', tags.map(capitalize).join(' · '), 'muted'));

  const list = document.createElement('div');
  list.className = 'saved-items';
  for (const item of outfit.items) {
    const row = document.createElement('div');
    row.className = 'saved-item';
    row.append(textElement('span', item.name), Shell.statusChip(item.status));
    list.appendChild(row);
  }
  card.append(list);
  return card;
}

async function loadOutfits() {
  try {
    const outfits = await readResponse(await authFetch('/outfits'));
    // Marks the outfits already saved, so their suggestion cards show "Saved" on every redraw.
    savedKeys.clear();
    for (const saved of outfits) {
      savedKeys.add(outfitKey(saved.items.map((item) => item.id), saved.occasion, saved.season));
    }
    savedOutfits.replaceChildren(...outfits.map(outfitCard));
    if (outfits.length === 0) {
      savedOutfits.append(emptyState('No saved outfits yet', 'Pick a few clean items above and save your first look.'));
    }
  } catch (error) {
    // If this fails, saving still works; the cards just aren't pre-marked.
    savedOutfits.replaceChildren(emptyState('Could not load saved outfits', error.message));
    Shell.toast(error.message, 'error');
  }
}

// ---------- Start ----------

let outfitsReady = loadOutfits();
updateActiveChips();
loadSuggestions();
loadItems();
