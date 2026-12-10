import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the Closet page (frontend/items.html, items-logic.js, items.js, items.css) and the
// login redirect rules. The logic files hold the pure rules, so they run here in a plain sandbox.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function load(file: string, global: string) {
  const sandbox: Record<string, any> = { URL, URLSearchParams };
  sandbox.window = sandbox;
  vm.runInNewContext(read(file), sandbox);
  return sandbox[global];
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const options = (html: string, id: string) => {
  const select = html.match(new RegExp(`<select[^>]*id="${id}"[\\s\\S]*?</select>`));
  expect(select).not.toBeNull();
  return [...select![0].matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => ({
    value: (m[1].match(/value="([^"]*)"/) || [, m[2]])[1],
    label: m[2],
  }));
};

describe('items.html', () => {
  const html = read('items.html');

  // US-I11: fixed categories in a dropdown, the same list in the add form and the filter.
  it('has a fixed category dropdown in the add form', () => {
    expect(options(html, 'category').map((o) => o.label)).toEqual(['Choose category', 'Tops', 'Bottoms', 'Dresses', 'Jackets', 'Shoes', 'Accessories']);
  });

  it('uses the same categories in the filter, plus "All categories"', () => {
    const add = options(html, 'category').filter((o) => o.value);
    const filter = options(html, 'filterCategory');
    expect(filter[0]).toEqual({ value: '', label: 'All categories' });
    expect(filter.slice(1)).toEqual(add);
  });

  it('has a season dropdown in the filter with the four seasons; "All seasons" is the only reset', () => {
    const add = options(html, 'season').filter((o) => o.value);
    const filter = options(html, 'filterSeason');
    expect(filter[0]).toEqual({ value: '', label: 'All seasons' });
    expect(filter.slice(1)).toEqual(add.filter((o) => o.value !== 'All Season'));
    expect(filter.map((o) => o.value)).not.toContain('All Season');
    expect(add.map((o) => o.value)).toContain('All Season');
  });

  // US-I9 / US-I10: the edit toggle for multi-select delete, and the form reused for editing.
  it('has a Select button in the My items header and the controls for selecting and deleting', () => {
    for (const id of ['selectModeButton', 'bulkBar', 'selectedCount', 'deleteSelectedButton', 'formHeading']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html.indexOf('id="selectModeButton"')).toBeGreaterThan(html.indexOf('>My items<') - 200);
  });

  it('loads the items logic before the page script, and the page styles', () => {
    expect(html).toContain('href="items.css"');
    expect(html.indexOf('items-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('items-logic.js')).toBeLessThan(html.indexOf('items.js"'));
  });

  // The Closet page has no "Go to ironing queue" button of its own: the sidebar's Ironing link
  // (shell.js NAV) is on every page.
  it('has no "Go to ironing queue" button; the sidebar links to Ironing', () => {
    expect(html).not.toContain('Go to ironing queue');
    expect(read('shell.js')).toContain("{ label: 'Ironing', href: 'ironing.html'");
  });

  it('never uses innerHTML, hex colors or plain fetch', () => {
    const js = (read('items.js') + read('items-logic.js')).replace(/^\s*\/\/.*$/gm, '');
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(js).not.toMatch(/(^|[^A-Za-z])fetch\(/);
    for (const file of ['items.html', 'items.js', 'items-logic.js', 'items.css']) {
      expect(read(file)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});

describe('the ironing link on the other pages', () => {
  it.each(['index.html', 'outfits.html', 'outfit-builder.html', 'outfit-suggestions.html'])('%s shows it as a button', (page) => {
    expect(read(page)).toMatch(/<a[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*href="ironing\.html"[^>]*>\s*Go to ironing queue/);
  });
});

describe('ItemsLogic lists', () => {
  const L = load('items-logic.js', 'ItemsLogic');

  it('has the six fixed categories and the five seasons', () => {
    expect(plain(L.CATEGORIES)).toEqual(['Tops', 'Bottoms', 'Dresses', 'Jackets', 'Shoes', 'Accessories']);
    expect(plain(L.SEASONS)).toEqual(['Spring', 'Summer', 'Autumn', 'Winter', 'All Season']);
  });

  it('keeps an item\'s old category in the list while editing, so it is not lost', () => {
    const base = ['Tops', 'Bottoms', 'Dresses', 'Jackets', 'Shoes', 'Accessories'];
    expect(plain(L.categoryOptions('Tops'))).toEqual(base);
    expect(plain(L.categoryOptions('tops'))).toEqual(base);
    expect(plain(L.categoryOptions('hoodie'))).toEqual([...base, 'hoodie']);
    expect(plain(L.categoryOptions(''))).toEqual(base);
  });
});

describe('ItemsLogic editing', () => {
  const L = load('items-logic.js', 'ItemsLogic');
  const item = { id: 1, name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton', photoUrl: 'https://x.test/a.png', status: 'clean' };
  const form = { name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton', photoUrl: 'https://x.test/a.png' };

  it('sends only the fields that changed, trimmed', () => {
    expect(plain(L.buildPatch(item, { ...form, name: '  Blue tee ', color: 'blue' }))).toEqual({ name: 'Blue tee', color: 'blue' });
  });

  it('sends nothing when nothing changed', () => {
    expect(plain(L.buildPatch(item, form))).toEqual({});
  });

  it('clears the photo with an empty string, and treats a missing photo as unchanged when left empty', () => {
    expect(plain(L.buildPatch(item, { ...form, photoUrl: '' }))).toEqual({ photoUrl: '' });
    expect(plain(L.buildPatch({ ...item, photoUrl: undefined }, { ...form, photoUrl: '' }))).toEqual({});
  });

  it('locks color and fabric unless the item is clean or dirty', () => {
    for (const s of ['clean', 'dirty']) expect(L.colorFabricLocked(s)).toBe(false);
    for (const s of ['in_laundry', 'washing', 'drying', 'ironing']) expect(L.colorFabricLocked(s)).toBe(true);
  });

  it('only shows photos with an https address (the same rule as the server)', () => {
    expect(L.safePhotoUrl('https://x.test/a.png')).toBe('https://x.test/a.png');
    for (const bad of ['http://x.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'not a url', '', undefined]) {
      expect(L.safePhotoUrl(bad)).toBeNull();
    }
  });
});

describe('ItemsLogic selecting and deleting', () => {
  const L = load('items-logic.js', 'ItemsLogic');

  it('toggles an id in the selection without changing the old one', () => {
    const start = [1, 2];
    expect(plain(L.toggleSelection(start, 3))).toEqual([1, 2, 3]);
    expect(plain(L.toggleSelection(start, 1))).toEqual([2]);
    expect(start).toEqual([1, 2]);
  });

  it('says how many items are selected', () => {
    expect(L.selectedText(0)).toBe('No items selected');
    expect(L.selectedText(1)).toBe('1 item selected');
    expect(L.selectedText(3)).toBe('3 items selected');
  });

  it('asks before deleting and says what else is touched', () => {
    expect(L.confirmText(1)).toBe('Delete 1 item? It is also removed from outfits, wear logs and laundry loads. This cannot be undone.');
    expect(L.confirmText(2)).toContain('Delete 2 items?');
  });

  it('deletes one after another, never at the same time, and keeps going after a failure', async () => {
    let running = 0;
    let max = 0;
    const order: number[] = [];
    const remove = async (item: { id: number }) => {
      running += 1;
      max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 5));
      running -= 1;
      if (item.id === 2) throw { status: 404, serverMessage: '' };
      order.push(item.id);
    };
    const outcomes = await L.deleteAll([{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }], remove);
    expect(max).toBe(1);
    expect(order).toEqual([1, 3]);
    expect(outcomes.map((o: any) => o.ok)).toEqual([true, false, true]);
  });

  it('summarizes the result and names each item that could not be deleted', () => {
    const all = L.summarizeDeletes([{ item: { name: 'A' }, ok: true }, { item: { name: 'B' }, ok: true }]);
    expect(plain(all)).toMatchObject({ tone: 'success', message: 'Deleted 2 items.', failed: [] });
    expect(L.summarizeDeletes([{ item: { name: 'A' }, ok: true }]).message).toBe('Deleted 1 item.');

    const some = L.summarizeDeletes([
      { item: { name: 'A' }, ok: true },
      { item: { name: 'B' }, ok: false, status: 404, serverMessage: '' },
      { item: { name: 'C' }, ok: false, status: 0, serverMessage: '' },
    ]);
    expect(some.tone).toBe('error');
    expect(some.message).toBe('Deleted 1 of 3 items. 2 failed.');
    expect(plain(some.failed)).toEqual([
      { name: 'B', reason: 'That item no longer exists. The list was refreshed.' },
      { name: 'C', reason: 'Could not reach the server. Check your connection and try again.' },
    ]);
    expect(L.summarizeDeletes([{ item: { name: 'A' }, ok: false, status: 500, serverMessage: '' }]).message).toBe('No items were deleted. 1 failed.');
  });
});

describe('ItemsLogic errors', () => {
  const L = load('items-logic.js', 'ItemsLogic');

  it.each([
    [0, 'Could not reach the server'],
    [400, 'Please check'],
    [401, 'session has expired'],
    [404, 'no longer exists'],
    [409, 'not allowed'],
    [500, 'error 500'],
  ])('status %s becomes a plain sentence, never JSON', (status, fragment) => {
    const text = L.describeError(status, '');
    expect(text).toContain(fragment);
    expect(text).not.toMatch(/[{}]|"error"/);
  });

  it('keeps the server sentence for a 400 and a 409', () => {
    expect(L.describeError(400, 'Item name is required')).toBe('Item name is required.');
    expect(L.describeError(409, 'Color and fabric can only be changed while the item is clean or dirty')).toBe(
      'Color and fabric can only be changed while the item is clean or dirty.'
    );
  });
});

describe('login redirect rules', () => {
  const L = load('login-logic.js', 'LoginLogic');

  // US-I13: logged out -> sent to login with a message; logged in -> the login page is skipped.
  it('says authentication is required and names the page that was asked for', () => {
    expect(L.authRequiredMessage('?next=laundry.html')).toBe('Authentication required. Please log in to open Laundry.');
    expect(L.authRequiredMessage('?next=wear-log.html')).toBe('Authentication required. Please log in to open Wear log.');
    expect(L.authRequiredMessage('?next=items.html')).toBe('Authentication required. Please log in to open Closet.');
  });

  it('says the session has expired when auth.js sent the visitor here after a 401', () => {
    const expired = 'Your session has expired. Please log in again.';
    expect(L.authRequiredMessage('?next=items.html&reason=expired')).toBe(expired);
    expect(L.authRequiredMessage('?reason=expired')).toBe(expired);
    // The page to go back to is still checked the same way.
    expect(L.redirectIfLoggedIn(true, '?next=https://evil.example&reason=expired')).toBe('items.html');
    expect(L.redirectIfLoggedIn(true, '?next=laundry.html&reason=expired')).toBe('laundry.html');
    // Any other reason keeps the usual message.
    expect(L.authRequiredMessage('?next=laundry.html&reason=other')).toBe('Authentication required. Please log in to open Laundry.');
  });

  it('shows no message when there is no (valid) page to go back to', () => {
    expect(L.authRequiredMessage('')).toBe('');
    expect(L.authRequiredMessage('?next=https://evil.example')).toBe('');
    expect(L.authRequiredMessage('?next=login.html')).toBe('');
  });

  it('skips the login page when someone is already logged in', () => {
    expect(L.redirectIfLoggedIn(true, '?next=laundry.html')).toBe('laundry.html');
    expect(L.redirectIfLoggedIn(true, '')).toBe('items.html');
    expect(L.redirectIfLoggedIn(true, '?next=https://evil.example')).toBe('items.html');
    expect(L.redirectIfLoggedIn(false, '?next=laundry.html')).toBeNull();
  });

  it('login.js uses both rules and auth.js is untouched by this', () => {
    const js = read('login.js');
    expect(js).toContain('redirectIfLoggedIn');
    expect(js).toContain('authRequiredMessage');
  });
});

// US-I9: editing happens in a small pop-up (a modal dialog), not in the add form.
describe('edit dialog', () => {
  const html = read('items.html');
  const dialog = html.match(/<dialog[\s\S]*?<\/dialog>/)?.[0] ?? '';

  it('has a dialog with its own form, fields, message, Save and Cancel', () => {
    expect(dialog).toContain('id="editDialog"');
    for (const id of ['editForm', 'editName', 'editCategory', 'editColor', 'editSeason', 'editFabric', 'editPhotoUrl', 'editMessage', 'editLockHint', 'editSaveButton', 'cancelEditButton']) {
      expect(dialog).toContain(`id="${id}"`);
    }
    expect(dialog).toMatch(/aria-labelledby="editHeading"/);
  });

  it('uses the same category and season lists as the add form', () => {
    expect(options(dialog, 'editCategory').filter((o) => o.value)).toEqual(options(html, 'category').filter((o) => o.value));
    expect(options(dialog, 'editSeason').filter((o) => o.value)).toEqual(options(html, 'season').filter((o) => o.value));
  });

  it('keeps the add form for adding only', () => {
    const add = html.slice(html.indexOf('id="itemForm"'), html.indexOf('</form>'));
    expect(add).not.toContain('cancelEditButton');
    expect(add).not.toContain('lockHint');
    const js = read('items.js');
    expect(js).toContain('showModal');
    expect(js).not.toContain("'Edit item'");
  });
});

// US-I15: item cards are equal-width horizontal cards, 3/2/1 per row, spaced only by the gap.
describe('closet card layout', () => {
  const L = load('items-logic.js', 'ItemsLogic');
  const theme = read('theme.css');
  const block = (selector: string) => {
    const at = theme.indexOf(selector + ' {');
    expect(at).toBeGreaterThan(-1);
    return theme.slice(at, theme.indexOf('}', at));
  };
  const items = (flags: boolean[]) => flags.map((f, i) => ({ id: i + 1, photoUrl: f ? 'https://x.test/a.png' : undefined }));
  const cells = (flags: boolean[]) => L.layoutItems(items(flags), (i: any) => Boolean(i.photoUrl));

  it('puts the items grid on the closet list only, and keeps the shared .card-grid as it was', () => {
    expect(read('items.html')).toMatch(/id="itemsList" class="card-grid item-grid"/);
    expect(block('.card-grid')).toContain('repeat(auto-fill, minmax(220px, 1fr))');
    expect(block('.card')).toContain('margin-bottom: 20px');
  });

  it('is a grid of equal columns that fill the row, with one 16px gap', () => {
    const grid = block('.card-grid.item-grid');
    expect(grid).toContain('display: grid');
    expect(grid).toContain('grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr))');
    expect(grid).toContain('gap: 16px');
    expect(grid).not.toContain('flex-wrap');
  });

  it('gives every card the same fixed height, at every screen size, with room for the 112px photo', () => {
    const card = block('.item-grid > .card');
    expect(card).toMatch(/height: 13\.6em;[\s\S]*box-sizing: border-box/);
    // In em so it grows with the user's text size; at the 15px body size it is 204px.
    const em = Number(/height: ([\d.]+)em/.exec(card)![1]);
    expect(em * 15).toBeGreaterThanOrEqual(112 + 2 * 20);
    expect(Math.round(em * 15)).toBe(204);
    const media = theme.slice(theme.indexOf('@media (max-width: 1100px)'), theme.indexOf('/* ---------- Chips'));
    expect(media).not.toMatch(/height:/);
  });

  it('cuts the name to two lines and each detail line to one, so content never changes the height', () => {
    const css = read('items.css');
    expect(css).toMatch(/\.item-grid > \.card h3 \{[^}]*display: -webkit-box;[^}]*-webkit-box-orient: vertical;[^}]*-webkit-line-clamp: 2;[^}]*line-clamp: 2;[^}]*overflow: hidden/);
    expect(css).toMatch(/\.item-grid > \.card \.item-body p \{[^}]*white-space: nowrap;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis/);
  });

  it('shows the full name and each full detail line on hover, set as a property (not HTML)', () => {
    const js = read('items.js');
    expect(js).toMatch(/const name = h\('h3', null, cap\(item\.name\)\);\s*name\.title = cap\(item\.name\);/);
    expect(js).toMatch(/line\.title = text;/);
    expect(js).toMatch(/detail\('muted', item\.category \+ ' · ' \+ item\.color\),\s*detail\(null, 'Season: ' \+ item\.season\),\s*detail\(null, 'Fabric: ' \+ item\.fabric\)/);
  });

  it('lets the grid size the cards: no fixed photo-card widths, and one column on phones', () => {
    expect(block('.card-grid.item-grid')).not.toContain('--photo-card-max');
    expect(theme).not.toContain('.item-grid > .card.has-photo { flex-basis');
    // minmax(min(300px, 100%), 1fr) never asks for more than the row, so phones get one column.
    expect(block('.card-grid.item-grid')).toContain('min(300px, 100%)');
  });

  it('never spans or stretches a card across grid columns', () => {
    expect(block('.item-grid > .card')).not.toContain('grid-column');
    expect(theme).not.toContain('span-6');
  });

  it('treats a photo that fails, or "loads" with no pixels, as broken, and draws the card compact', () => {
    const js = read('items.js');
    // The error and zero-pixel checks live in item-photo.js (shared with the wear history).
    expect(js).toContain('onBroken: markBroken');
    const helper = read('item-photo.js');
    expect(helper).toMatch(/addEventListener\('error', broken\)/);
    expect(helper).toMatch(/addEventListener\('load', \(\) => \{\s*if \(image\.naturalWidth === 0\) broken\(\);/);
    expect(js).toMatch(/brokenPhotos\.add\(item\.id\);\s*renderItems\(\);/);
    expect(js).not.toContain('innerHTML');
  });

  it('left-aligns the text, centers it vertically, and has no margin on the cards', () => {
    expect(block('.item-grid > .card')).toMatch(/margin: 0;[\s\S]*align-items: center;[\s\S]*text-align: left/);
  });

  it('puts a square photo (112px, down to 72px on narrow cards) in a right column, 12px from the text block, which keeps at least 150px', () => {
    expect(block('.item-grid .item-body')).toContain('flex: 1');
    expect(block('.item-grid > .card.has-photo')).toContain('container-type: inline-size');
    expect(block('.item-grid .item-photo')).toMatch(/width: clamp\(72px, calc\(100cqi - 162px\), 112px\);[\s\S]*aspect-ratio: 1;[\s\S]*border-radius: 8px;[\s\S]*object-fit: cover/);
    expect(block('.item-grid > .card')).toMatch(/align-items: center;\s*gap: 12px;/);
  });

  it('keeps the photo clear of the pen: the centred photo starts below the 32px pen, so no pen column is needed', () => {
    expect(block('.item-grid > .card.has-photo')).not.toContain('padding-right');
    const em = Number(/height: ([\d.]+)em/.exec(block('.item-grid > .card'))![1]);
    const photoTop = (em * 15 - 112) / 2; // the largest photo, centred in the 204px card
    expect(photoTop).toBeGreaterThan(10 + 32);
  });

  it('keeps names clear of the pen on cards without a photo only', () => {
    expect(read('items.css')).toMatch(/\.item-grid > \.card:not\(\.has-photo\) h3 \{[^}]*padding-right: 40px/);
  });

  it('has no hover lift unless the card can be selected', () => {
    expect(block('.item-grid > .card:hover')).toMatch(/transform: none;[\s\S]*box-shadow: none/);
    expect(theme).toMatch(/\.item-grid > \.card\.is-selectable:hover/);
  });

  it('shows photo cards first, in their own order, then the text-only cards', () => {
    expect(cells([false, true, false, true, true, false]).map((c: any) => c.item.id)).toEqual([2, 4, 5, 1, 3, 6]);
    expect(cells([])).toEqual([]);
  });

  it('returns only the item and whether it has a photo: no span', () => {
    expect(plain(cells([true, false]).map((c: any) => Object.keys(c).sort()))).toEqual([['item', 'photo'], ['item', 'photo']]);
  });

  it('does not change its input, and asks the predicate who has a (working) photo', () => {
    const input = items([false, true]);
    const copy = JSON.parse(JSON.stringify(input));
    const result = L.layoutItems(input, (i: any) => i.id === 1);
    expect(JSON.parse(JSON.stringify(input))).toEqual(copy);
    expect(result.map((c: any) => [c.item.id, c.photo])).toEqual([[1, true], [2, false]]);
  });
});

// Closet page behaviour that lives in items.js (round 7): selection, filters, expired session, add.
describe('closet page behaviour', () => {
  // Line endings are normalised so the function slices below work on any checkout.
  const html = read('items.html').split(String.fromCharCode(13)).join('');
  const js = read('items.js').split(String.fromCharCode(13)).join('');
  const fn = (name: string) => js.slice(js.indexOf(name), js.indexOf('\n  }\n', js.indexOf(name)));

  it('only deletes items that are both selected and shown, and the confirm states that count', () => {
    expect(js).toMatch(/function visibleSelected\(\) \{\s*return visibleItems\(\)\.filter\(\(item\) => state\.selected\.includes\(item\.id\)\);/);
    expect(fn('async function deleteSelected()')).toMatch(/const chosen = visibleSelected\(\);\s*if \(chosen\.length === 0\) return;/);
    expect(js).toMatch(/const count = visibleSelected\(\)\.length;\s*if \(count === 0\) return;\s*el\.confirmText\.textContent = L\.confirmText\(count\);/);
    const bar = fn('function renderBulkBar()');
    expect(bar).toContain('const picked = visibleSelected().length;');
    expect(bar).toContain('const shown = visibleItems().length;');
    expect(bar).toContain("el.selectAll.textContent = picked === shown && picked > 0 ? 'Clear selection' : 'Select all';");
    expect(js).toMatch(/state\.selected = visibleSelected\(\)\.length === all\.length \? \[\] : all;/);
  });

  it('clears the selection whenever a filter changes (status chip, category, color, season, Clear filters)', () => {
    expect(js).toMatch(/state\.status = chip\.dataset\.status;\s*clearSelection\(\);/);
    expect(fn('function applyServerFilters()')).toMatch(/clearSelection\(\);[\s\S]*loadItems\(\);/);
    expect(js).toContain("byId('clearFilters').addEventListener('click', clearAllFilters);");
    expect(fn('function clearAllFilters()')).toMatch(/el\.search\.value = '';[\s\S]*applyServerFilters\(\);/);
    expect(js).toMatch(/el\.search\.addEventListener\('input', \(\) => \{\s*clearSelection\(\);\s*renderItems\(\);/);
  });

  it('names the toggle "Select" ("Done" while active), with an aria-label and aria-pressed; the pen keeps "Edit <name>"', () => {
    expect(html).toContain('id="selectModeButton" aria-pressed="false" aria-label="Select items to delete">Select</button>');
    expect(js).toContain("el.selectMode.textContent = on ? 'Done' : 'Select';");
    expect(js).toContain("el.selectMode.setAttribute('aria-pressed', String(on));");
    // While active, the visible "Done" must be the accessible name (WCAG 2.5.3 label in name).
    expect(js).toMatch(/if \(on\) el\.selectMode\.removeAttribute\('aria-label'\);\s*else el\.selectMode\.setAttribute\('aria-label', 'Select items to delete'\);/);
    expect(js).toContain("pen.setAttribute('aria-label', 'Edit ' + item.name);");
  });

  it('applies every filter at once: no Apply button, selects on change, color after a 300ms pause', () => {
    expect(html).not.toContain('applyFilters');
    expect(js).not.toContain('applyFilters');
    expect(html).toContain('id="clearFilters"');
    // Clear filters sits beside the filter inputs (right after Season), not on a row of its own.
    expect(html).toMatch(/id="filterSeason"[\s\S]*?<\/select>\s*<\/div>\s*<div class="filter-clear">\s*<button[^>]*id="clearFilters"/);
    expect(html).not.toContain('filter-actions');
    expect(js).toContain("el.filterCategory.addEventListener('change', applyServerFilters);");
    expect(js).toContain("el.filterSeason.addEventListener('change', applyServerFilters);");
    expect(js).toMatch(/el\.filterColor\.addEventListener\('input', \(\) => \{\s*clearTimeout\(colorTimer\);\s*colorTimer = setTimeout\(applyServerFilters, 300\);/);
  });

  it('asks for Fabric before Season in the add form', () => {
    const html = read('items.html');
    const at = (id: string) => html.indexOf(`<label for="${id}">`);
    expect(at('color')).toBeGreaterThan(-1);
    expect(at('fabric')).toBeGreaterThan(at('color'));
    expect(at('season')).toBeGreaterThan(at('fabric'));
    expect(at('photoUrl')).toBeGreaterThan(at('season'));
  });

  it('keeps all five filters and Clear filters on one line on a desktop-width page', () => {
    const css = read('items.css');
    // The filter fields shrink to share the row (flex-basis 0) instead of a fixed 240px that wraps.
    expect(css).toMatch(/\.form-grid\.filters > div:not\(\.filter-clear\) \{[^}]*flex: 1 1 0/);
    expect(css).toMatch(/\.form-grid\.filters \{[^}]*flex-wrap: nowrap/);
  });

  // US-closet filter by fabric: a text box like Color, not a drop-down; it filters as you type.
  it('has a Fabric text box between Color and Season, not a drop-down', () => {
    expect(html).toMatch(/<label for="filterFabric">Fabric<\/label>\s*<input id="filterFabric" placeholder="e\.g\. Cotton"[^>]*>/);
    expect(html).not.toMatch(/<select id="filterFabric"/);
    expect(html.indexOf('id="filterColor"')).toBeLessThan(html.indexOf('id="filterFabric"'));
    expect(html.indexOf('id="filterFabric"')).toBeLessThan(html.indexOf('id="filterSeason"'));
  });

  it('filters by fabric as you type, after the same 300ms pause, through the server', () => {
    expect(js).toContain("el.filterFabric = byId('filterFabric');");
    expect(js).toMatch(/el\.filterFabric\.addEventListener\('input', \(\) => \{\s*clearTimeout\(colorTimer\);\s*colorTimer = setTimeout\(applyServerFilters, 300\);\s*\}\);/);
    expect(js).toMatch(/const fabric = el\.filterFabric\.value\.trim\(\);/);
    expect(js).toMatch(/if \(fabric\) params\.set\('fabric', fabric\);/);
    expect(js).toMatch(/fabric: el\.filterFabric\.value\.trim\(\),/);
  });

  it('clears the fabric text with the other filters', () => {
    expect(fn('function clearAllFilters()')).toContain("el.filterFabric.value = '';");
  });

  it('ignores a list that arrives after a newer load started', () => {
    const load = fn('async function loadItems()');
    expect(load).toMatch(/const load = \+\+loadCounter;/);
    expect(load).toMatch(/const items = await request\('GET', [^;]+;\s*if \(load !== loadCounter\) return;\s*state\.items = items;/);
    expect(load).toMatch(/catch \(error\) \{\s*if \(load !== loadCounter\) return;/);
  });

  it('shows no error toast or message for a 401 (auth.js is already taking the visitor to the login page)', () => {
    const req = fn('async function request(');
    expect(req).toMatch(/if \(response\.status === 401\) return new Promise\(\(\) => \{\}\);/);
    // The 401 check comes before any error is thrown, so no catch block ever sees it.
    expect(req.indexOf('response.status === 401')).toBeLessThan(req.indexOf('throw new ApiError(response.status'));
  });

  it('has an inline "Discard your changes?" bar in the edit dialog (not window.confirm)', () => {
    const dialog = html.slice(html.indexOf('<dialog id="editDialog"'), html.indexOf('</dialog>'));
    expect(dialog).toMatch(/id="discardBar" role="alert" hidden>\s*<span>Discard your changes\?<\/span>/);
    expect(dialog).toMatch(/id="keepEditingButton">Keep editing<\/button>/);
    expect(dialog).toMatch(/id="discardButton">Discard<\/button>/);
    const code = js.replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/window\.confirm|\bconfirm\(/);
  });

  it('closes at once without changes, and asks first with changes, for Cancel, a backdrop click and Escape', () => {
    expect(js).toMatch(/function hasChanges\(\) \{\s*return Boolean\(state\.editing\) && Object\.keys\(L\.buildPatch\(state\.editing, editValues\(\)\)\)\.length > 0;/);
    expect(fn('function requestCloseEdit()')).toMatch(/if \(!hasChanges\(\)\) \{\s*closeEdit\(\);\s*return;\s*\}\s*el\.discardBar\.hidden = false;\s*el\.keepEditing\.focus\(\);/);
    expect(js).toContain("el.editCancel.addEventListener('click', requestCloseEdit);");
    expect(js).toMatch(/if \(event\.target === el\.editDialog\) requestCloseEdit\(\);/);
    // Escape is caught on keydown (Chrome stops letting a page cancel a repeated "cancel" event),
    // with the cancel event as a fallback.
    expect(js).toMatch(/el\.editDialog\.addEventListener\('keydown', \(event\) => \{\s*if \(event\.key !== 'Escape'\) return;\s*event\.preventDefault\(\);\s*onEscape\(\);/);
    expect(js).toMatch(/el\.editDialog\.addEventListener\('cancel', \(event\) => \{\s*event\.preventDefault\(\);\s*onEscape\(\);/);
    expect(fn('function onEscape()')).toMatch(/if \(!el\.discardBar\.hidden\) \{\s*hideDiscard\(\);\s*el\.editName\.focus\(\);\s*return;\s*\}\s*requestCloseEdit\(\);/);
    expect(js).toContain("el.discard.addEventListener('click', closeEdit);");
    expect(js).toMatch(/el\.keepEditing\.addEventListener\('click', \(\) => \{\s*hideDiscard\(\);\s*el\.editName\.focus\(\);/);
  });

  it('asks for an https photo link in the add form and the edit dialog', () => {
    for (const id of ['photoUrl', 'editPhotoUrl']) {
      expect(html).toContain(`<label for="${id}">Photo link (optional, https://)</label>`);
      expect(html).toMatch(new RegExp(`id="${id}" name="photoUrl" type="url" placeholder="https://example\\.com/photo\\.jpg" pattern="https://\\.\\*" title="Photo link must start with https://"`));
    }
  });

  it('says "Item added successfully!" once, in a toast; the inline message is only for errors', () => {
    expect(js.match(/Item added successfully!/g)).toHaveLength(1);
    expect(js).toContain("Shell.toast('Item added successfully!', 'success');");
    expect(js).not.toMatch(/showMessage\([^)]*'success'\)/);
    expect(js).toMatch(/showMessage\(sentence\(error\), 'error'\);/);
  });
});

// Round 9: counts, empty states, photo check, name search, a new item always visible.
describe('closet list helpers', () => {
  const L = load('items-logic.js', 'ItemsLogic');
  const item = { name: 'Blue Oxford Shirt', category: 'Tops', color: 'Light blue', season: 'Summer', status: 'clean' };

  it('counts as "No items", "1 item", "8 items"', () => {
    expect(L.countText(0)).toBe('No items');
    expect(L.countText(1)).toBe('1 item');
    expect(L.countText(8)).toBe('8 items');
  });

  it('searches names case-insensitively, and an empty search matches all', () => {
    expect(L.matchesSearch(item, 'oxford')).toBe(true);
    expect(L.matchesSearch(item, '  SHIRT ')).toBe(true);
    expect(L.matchesSearch(item, 'jeans')).toBe(false);
    expect(L.matchesSearch(item, '')).toBe(true);
  });

  it('tells whether the filters would show an item, with the same rules as the server and the chips', () => {
    expect(L.matchesFilters(item, {})).toBe(true);
    expect(L.matchesFilters(item, { category: 'tops', season: 'SUMMER', color: 'BLUE', status: 'clean', search: 'shirt' })).toBe(true);
    expect(L.matchesFilters(item, { category: 'Shoes' })).toBe(false);
    expect(L.matchesFilters(item, { season: 'Winter' })).toBe(false);
    expect(L.matchesFilters(item, { color: 'red' })).toBe(false);
    expect(L.matchesFilters({ ...item, fabric: 'Organic cotton' }, { fabric: ' COTTON ' })).toBe(true);
    expect(L.matchesFilters({ ...item, fabric: 'wool' }, { fabric: 'cotton' })).toBe(false);
    expect(L.matchesFilters({ ...item, fabric: undefined }, { fabric: 'cotton' })).toBe(false);
    expect(L.matchesFilters(item, { status: 'dirty' })).toBe(false);
    expect(L.matchesFilters(item, { search: 'jeans' })).toBe(false);
    expect(L.matchesFilters({ ...item, status: 'washing' }, { status: 'in_laundry' })).toBe(true);
  });

  it('shows items worn all year under every season filter', () => {
    const allYear = { ...item, season: 'All Season' };
    expect(L.matchesFilters(allYear, { season: 'Winter' })).toBe(true);
    expect(L.matchesFilters(allYear, { season: 'summer' })).toBe(true);
    expect(L.matchesFilters(item, { season: 'Winter' })).toBe(false);
  });

  it('knows when any filter or search is in use', () => {
    expect(L.filtersActive({ category: '', season: '', color: '  ', fabric: ' ', status: '', search: ' ' })).toBe(false);
    for (const f of [{ category: 'Tops' }, { season: 'Winter' }, { color: 'red' }, { fabric: 'wool' }, { status: 'dirty' }, { search: 'x' }]) {
      expect(L.filtersActive(f)).toBe(true);
    }
  });
});

describe('closet list behaviour (round 9)', () => {
  const html = read('items.html').split(String.fromCharCode(13)).join('');
  const js = read('items.js').split(String.fromCharCode(13)).join('');
  const css = read('items.css');
  const fn = (name: string) => js.slice(js.indexOf(name), js.indexOf('\n  }\n', js.indexOf(name)));

  it('keeps a card in place when its photo fails, loads photos at once, and retries a newly saved link', () => {
    expect(js).toContain('const hasSafeUrl = (item) => L.safePhotoUrl(item.photoUrl) !== null;');
    expect(fn('function renderItems()')).toContain('items.map((item) => ({ item, photo: hasPhoto(item) }))');
    expect(js).not.toMatch(/loading = 'lazy'/);
    expect(js).toMatch(/if \('photoUrl' in patch\) brokenPhotos\.delete\(editing\.id\);/);
  });

  it('shows the count as "N items"', () => {
    expect(fn('function renderItems()')).toContain('setCount(L.countText(items.length), String(items.length));');
    expect(js).not.toContain('item(s) found');
  });

  it('explains an empty list: an empty closet (focus the name field) or no match (clear filters)', () => {
    const empty = fn('function showEmpty()');
    expect(empty).toContain('const filtered = L.filtersActive(currentFilters());');
    expect(empty).toMatch(/if \(!filtered\) \{\s*box\.appendChild\(h\('p', null, 'Your closet is empty\. Add your first item above\.'\)\);/);
    expect(empty).toContain("add.addEventListener('click', () => el.name.focus());");
    expect(empty).toContain("box.appendChild(h('p', null, 'No items match these filters.'));");
    // The way out of "no match" is the Clear filters button of the filter row.
    expect(html).toContain('id="clearFilters"');
    expect(js).toContain("byId('clearFilters').addEventListener('click', clearAllFilters)");
    expect(empty).not.toMatch(/innerHTML/);
  });

  it('has a name search above the filters that narrows the list as you type', () => {
    expect(html).toMatch(/<label for="searchName">Search by name<\/label>\s*<input id="searchName" type="search"/);
    // The search is the first field of the filter row.
    expect(html.indexOf('id="searchName"')).toBeGreaterThan(html.indexOf('class="form-grid filters"'));
    expect(html.indexOf('id="searchName"')).toBeLessThan(html.indexOf('id="filterCategory"'));
    expect(fn('function visibleItems()')).toContain('L.matchesFilters(i, { status: state.status, search })');
  });

  it('checks the photo link as it is typed: a 112px preview for https, a hint otherwise, in both forms', () => {
    for (const id of ['photoCheck', 'editPhotoCheck']) expect(html).toContain(`<div id="${id}" class="photo-check" aria-live="polite" hidden></div>`);
    const check = fn('function updatePhotoCheck(');
    expect(check).toContain("box.appendChild(h('p', 'field-hint', 'Photo link must start with https://'));");
    expect(check).toContain(`"This link doesn't show a picture."`);
    expect(check).toContain("preview.referrerPolicy = 'no-referrer';");
    expect(check).not.toMatch(/innerHTML/);
    expect(js).toContain("el.photoUrl.addEventListener('input', () => updatePhotoCheck(el.photoUrl, el.photoCheck));");
    expect(js).toContain("el.editPhotoUrl.addEventListener('input', () => updatePhotoCheck(el.editPhotoUrl, el.editPhotoCheck));");
    expect(css).toMatch(/\.photo-preview \{[^}]*width: 112px;[^}]*height: 112px;/);
  });

  it('always shows a newly added item: filters that would hide it are cleared, and the toast says so', () => {
    const add = fn('async function submitAdd(');
    expect(add).toMatch(/if \(L\.filtersActive\(currentFilters\(\)\) && !L\.matchesFilters\(added \|\| item, currentFilters\(\)\)\) \{\s*Shell\.toast\('Item added\. Filters were cleared so you can see it\.', 'success'\);\s*clearAllFilters\(\);/);
    expect(add).toMatch(/else \{\s*Shell\.toast\('Item added successfully!', 'success'\);\s*await loadItems\(\);/);
  });
});

// Round 10: every select on the site uses the theme (customizable select where supported).
describe('themed dropdowns', () => {
  const theme = read('theme.css');
  const block = theme.slice(theme.indexOf('/* ---------- Dropdowns (select)'), theme.indexOf('/* ---------- Dropdowns (select)') + 1600);
  const enhanced = block.slice(block.indexOf('@supports (appearance: base-select) {'));

  it('only switches to the customizable select where the browser supports it', () => {
    expect(block).toMatch(/@supports \(appearance: base-select\) \{\s*select,\s*::picker\(select\) \{ appearance: base-select; \}/);
    // Everywhere else: the native list, tinted with the accent and following the light/dark scheme.
    expect(block).toContain('select { accent-color: var(--accent); cursor: pointer; }');
    expect(theme).toContain('html[data-theme="dark"] { color-scheme: dark; }');
  });

  it('styles the list and its options with theme colors only (no blue, no hex)', () => {
    expect(enhanced).toMatch(/::picker\(select\) \{[^}]*background: var\(--surface\);[^}]*border: 1\.5px solid var\(--border\);[^}]*border-radius: 12px;[^}]*box-shadow: var\(--shadow\);/);
    expect(enhanced).toMatch(/option:hover,\s*option:focus-visible \{[^}]*background: var\(--accent-soft-bg\);[^}]*color: var\(--accent-soft-fg\);/);
    expect(enhanced).toContain('option:checked { font-weight: 600; }');
    expect(enhanced).toContain('option::checkmark { color: var(--accent); }');
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|\bblue\b/i);
  });

  it('keeps the same focus style as the other inputs (accent border)', () => {
    expect(theme).toMatch(/input:focus, select:focus, textarea:focus \{\s*outline: none;\s*border-color: var\(--accent\);/);
  });
});
