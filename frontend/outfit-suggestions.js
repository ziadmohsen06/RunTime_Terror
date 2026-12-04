// Logic for outfit-suggestions.html.

const occasionChips = document.getElementById('occasionChips');
const seasonChips = document.getElementById('seasonChips');
const message = document.getElementById('message');
const contextLabel = document.getElementById('contextLabel');
const results = document.getElementById('results');

let occasion = 'casual';
let season = 'summer';

function showMessage(text, type) {
  message.textContent = text;
  message.className = type ? `notice notice-${type}` : '';
}

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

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

function scoreBar(part) {
  const bar = document.createElement('div');
  bar.className = 'score-bar';
  const label = textElement('div', '', 'label');
  label.append(textElement('span', capitalize(part.rule)), textElement('span', String(part.score)));
  const track = document.createElement('div');
  track.className = 'track';
  const fill = document.createElement('div');
  fill.className = 'fill';
  fill.style.width = `${Math.max(0, Math.min(100, part.score))}%`;
  track.appendChild(fill);
  bar.append(label, track);
  return bar;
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

function suggestionCard(outfit, index) {
  const card = textElement('div', '', index === 0 ? 'card static suggestion is-top' : 'card static suggestion');

  const head = document.createElement('div');
  head.className = 'suggestion-head';
  head.append(textElement('h3', index === 0 ? 'Best match' : `Option ${index + 1}`), textElement('span', `Score ${outfit.totalScore}`, 'count-badge'));

  const list = document.createElement('ul');
  list.className = 'piece-list';
  list.append(...outfit.items.map(piece));

  const bars = document.createElement('div');
  bars.className = 'score-bars';
  bars.append(...outfit.breakdown.map(scoreBar));

  card.append(head, list, bars);
  return card;
}

function emptyState(title, text) {
  const box = textElement('div', '', 'empty-state');
  box.append(textElement('h3', title), textElement('p', text, 'muted'));
  return box;
}

function skeletons() {
  return Array.from({ length: 3 }, () => textElement('div', '', 'skeleton'));
}

async function loadSuggestions() {
  showMessage('');
  results.setAttribute('aria-busy', 'true');
  results.replaceChildren(...skeletons());

  const query = new URLSearchParams({ occasion, season });

  try {
    const response = await authFetch(`/outfits/suggestions?${query}`);
    let body = [];
    try {
      body = await response.json();
    } catch {
      // The response may not contain JSON.
    }
    if (!response.ok) {
      // Covers: an unknown occasion or season reaching the API despite the fixed chip set.
      throw new Error(body.error?.message || 'Something went wrong. Please try again.');
    }

    if (body.length === 0) {
      results.replaceChildren(
        emptyState('No outfit yet', 'You need a clean top and bottom, or a clean dress or suit. Wash or iron something in the laundry pages first.')
      );
      return;
    }

    results.replaceChildren(...body.map(suggestionCard));
  } catch (error) {
    results.replaceChildren(emptyState('Could not load suggestions', 'Pick an occasion or season again to retry.'));
    showMessage(error.message, 'error');
    Shell.toast(error.message, 'error');
  } finally {
    results.removeAttribute('aria-busy');
  }
}

occasionChips.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-occasion]');
  if (!chip) return;
  occasion = chip.dataset.occasion;
  updateActiveChips();
  loadSuggestions();
});

seasonChips.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-season]');
  if (!chip) return;
  season = chip.dataset.season;
  updateActiveChips();
  loadSuggestions();
});

updateActiveChips();
loadSuggestions();
