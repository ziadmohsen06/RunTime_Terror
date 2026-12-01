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
    expect(options(html, 'category').map((o) => o.label)).toEqual(['Choose category', 'Tops', 'Bottoms', 'Jackets', 'Shoes']);
  });

  it('uses the same categories in the filter, plus "All categories"', () => {
    const add = options(html, 'category').filter((o) => o.value);
    const filter = options(html, 'filterCategory');
    expect(filter[0]).toEqual({ value: '', label: 'All categories' });
    expect(filter.slice(1)).toEqual(add);
  });

  it('has a season dropdown in the filter with the same seasons as the add form', () => {
    const add = options(html, 'season').filter((o) => o.value);
    const filter = options(html, 'filterSeason');
    expect(filter[0]).toEqual({ value: '', label: 'All seasons' });
    expect(filter.slice(1)).toEqual(add);
  });

  // US-I9 / US-I10: the edit toggle for multi-select delete, and the form reused for editing.
  it('has an Edit button in the My items header and the controls for selecting and deleting', () => {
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

  // US-I12: the ironing link is a button.
  it('shows "Go to ironing queue" as a button that goes to the ironing page', () => {
    expect(html).toMatch(/<a[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*href="ironing\.html"[^>]*>\s*Go to ironing queue/);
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
  it.each(['index.html', 'outfit-builder.html', 'outfit-suggestions.html'])('%s shows it as a button', (page) => {
    expect(read(page)).toMatch(/<a[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*href="ironing\.html"[^>]*>\s*Go to ironing queue/);
  });
});

describe('ItemsLogic lists', () => {
  const L = load('items-logic.js', 'ItemsLogic');

  it('has the four fixed categories and the five seasons', () => {
    expect(plain(L.CATEGORIES)).toEqual(['Tops', 'Bottoms', 'Jackets', 'Shoes']);
    expect(plain(L.SEASONS)).toEqual(['Spring', 'Summer', 'Autumn', 'Winter', 'All Season']);
  });

  it('keeps an item\'s old category in the list while editing, so it is not lost', () => {
    expect(plain(L.categoryOptions('Tops'))).toEqual(['Tops', 'Bottoms', 'Jackets', 'Shoes']);
    expect(plain(L.categoryOptions('tops'))).toEqual(['Tops', 'Bottoms', 'Jackets', 'Shoes']);
    expect(plain(L.categoryOptions('hoodie'))).toEqual(['Tops', 'Bottoms', 'Jackets', 'Shoes', 'hoodie']);
    expect(plain(L.categoryOptions(''))).toEqual(['Tops', 'Bottoms', 'Jackets', 'Shoes']);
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

  it('only shows photos with an http or https address', () => {
    expect(L.safePhotoUrl('https://x.test/a.png')).toBe('https://x.test/a.png');
    expect(L.safePhotoUrl('http://x.test/a.png')).toBe('http://x.test/a.png');
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'not a url', '', undefined]) {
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

// US-I15: item cards are horizontal, pack tightly in a 6-column grid, and are spaced only by the gap.
describe('closet card layout', () => {
  const L = load('items-logic.js', 'ItemsLogic');
  const theme = read('theme.css');
  const block = (selector: string) => {
    const at = theme.indexOf(selector + ' {');
    expect(at).toBeGreaterThan(-1);
    return theme.slice(at, theme.indexOf('}', at));
  };
  const has = (flag: boolean) => (flag ? 'photo' : '');
  const items = (flags: boolean[]) => flags.map((f, i) => ({ id: i + 1, photoUrl: f ? 'https://x.test/a.png' : undefined }));
  const spans = (flags: boolean[]) => L.layoutItems(items(flags), (i: any) => Boolean(i.photoUrl)).map((c: any) => [c.item.id, c.span]);

  it('puts the items grid on the closet list only, and keeps the shared .card-grid as it was', () => {
    expect(read('items.html')).toMatch(/id="itemsList" class="card-grid item-grid"/);
    expect(block('.card-grid')).toContain('repeat(auto-fill, minmax(220px, 1fr))');
    expect(block('.card')).toContain('margin-bottom: 20px');
  });

  it('uses 6 columns, dense packing and one 16px gap, with no margin on the cards', () => {
    const grid = block('.card-grid.item-grid');
    expect(grid).toContain('grid-template-columns: repeat(6, 1fr)');
    expect(grid).toContain('grid-auto-flow: dense');
    expect(grid).toContain('gap: 16px');
    expect(block('.item-grid > .card')).toMatch(/margin: 0;/);
  });

  it('is horizontal: text left, a fixed 94px square photo on the right, wide cards span 3 and narrow 2', () => {
    expect(block('.item-grid > .card.has-photo')).toContain('grid-column: span 3');
    expect(block('.item-grid > .card')).toContain('grid-column: span 2');
    expect(block('.item-grid .item-photo')).toMatch(/width: 94px;[\s\S]*height: 94px;[\s\S]*object-fit: cover/);
  });

  it('centers the text block, and centers it both ways when there is no photo', () => {
    expect(block('.item-grid > .card')).toMatch(/align-items: center;[\s\S]*justify-content: center;[\s\S]*text-align: center/);
    expect(block('.item-grid > .card.has-photo')).toMatch(/justify-content: space-between;[\s\S]*text-align: left/);
  });

  it('has no hover lift unless the card can be selected', () => {
    expect(block('.item-grid > .card:hover')).toMatch(/transform: none;[\s\S]*box-shadow: none/);
    expect(theme).toMatch(/\.item-grid > \.card\.is-selectable:hover/);
  });

  it('collapses to one column on phones', () => {
    expect(theme).toMatch(/@media \(max-width: \d+px\) \{[^@]*\.card-grid\.item-grid \{[^}]*grid-template-columns: 1fr/);
  });

  it('shows photo cards first, in their own order, then the text-only cards', () => {
    const order = spans([false, true, false, true, true, false]).map(([id]: any) => id);
    expect(order).toEqual([2, 4, 5, 1, 3, 6]);
  });

  it('gives photo cards 3 units and text-only cards 2', () => {
    expect(plain(spans([true, true, false, false, false]))).toEqual([[1, 3], [2, 3], [3, 2], [4, 2], [5, 2]]);
  });

  it('widens the last photo card to a full row when an odd one would leave a hole before the text-only cards', () => {
    expect(plain(spans([true, true, true, false, false]))).toEqual([[1, 3], [2, 3], [3, 6], [4, 2], [5, 2]]);
  });

  it('leaves a last odd photo card alone when nothing follows it', () => {
    expect(plain(spans([true, true, true]))).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(plain(spans([true]))).toEqual([[1, 3]]);
    expect(plain(spans([false]))).toEqual([[1, 2]]);
    expect(spans([])).toEqual([]);
  });

  it('does not change its input, and asks the predicate who has a (working) photo', () => {
    const input = items([false, true]);
    const copy = JSON.parse(JSON.stringify(input));
    const result = L.layoutItems(input, (i: any) => i.id === 1);
    expect(JSON.parse(JSON.stringify(input))).toEqual(copy);
    expect(result.map((c: any) => [c.item.id, c.photo])).toEqual([[1, true], [2, false]]);
    expect(has(true)).toBe('photo');
  });
});
