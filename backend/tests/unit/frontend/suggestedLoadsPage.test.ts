import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the "Suggested loads" part of the Laundry page (frontend/suggested-loads-logic.js).
// The logic file holds the pure rules, so it runs here in a plain sandbox like laundry-logic.js.
// laundry.js only wires these rules to the DOM and the API.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('laundry-logic.js'), sandbox);
  vm.runInNewContext(read('suggested-loads-logic.js'), sandbox);
  return sandbox.SuggestedLoadsLogic;
}

const suggestion = (label: string, items: Array<{ id: number; name: string }>, needsIroning: number[] = []) => ({
  label,
  colorGroup: 'light',
  fabricGroup: 'regular',
  itemIds: items.map((i) => i.id),
  items: items.map((i) => ({ ...i, category: 'top', color: 'white', fabric: 'cotton', status: 'dirty' })),
  needsIroning,
});

describe('laundry.html (suggested loads)', () => {
  const html = read('laundry.html');

  it('has the suggested loads section and loads its logic before the page script', () => {
    for (const id of ['suggestedLoads', 'createAllButton']) expect(html).toContain(`id="${id}"`);
    expect(html.indexOf('suggested-loads-logic.js')).toBeGreaterThan(html.indexOf('laundry-logic.js'));
    expect(html.indexOf('suggested-loads-logic.js')).toBeLessThan(html.indexOf('laundry.js"'));
  });

  it('puts the suggestions above the manual "Create a load" card', () => {
    expect(html.indexOf('id="suggestedLoads"')).toBeLessThan(html.indexOf('id="dirtyItems"'));
  });

  it('has no hardcoded hex color in the new logic file', () => {
    expect(read('suggested-loads-logic.js')).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('the page script never uses innerHTML and calls the API only through authFetch', () => {
    const js = (read('laundry.js') + read('suggested-loads-logic.js')).replace(/^\s*\/\/.*$/gm, ''); // ignore comments
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(js).not.toMatch(/(^|[^A-Za-z])fetch\(/);
    expect(read('laundry.js')).toContain('/laundry/suggested-loads');
  });
});

describe('SuggestedLoadsLogic view model', () => {
  const L = loadLogic();
  const s = suggestion('Light / Regular', [{ id: 1, name: 'White tee' }, { id: 2, name: 'Linen shirt' }], [2]);

  it('shows the label, the item count and each item', () => {
    const vm1 = L.viewModel(s);
    expect(vm1.title).toBe('Light / Regular');
    expect(vm1.countText).toBe('2 items');
    expect(vm1.items.map((i: any) => i.name)).toEqual(['White tee', 'Linen shirt']);
    expect(vm1.items.map((i: any) => i.needsIroning)).toEqual([false, true]);
    expect(vm1.items[0].details).toBe('top · white · cotton');
  });

  it('uses the singular for one item', () => {
    expect(L.viewModel(suggestion('x', [{ id: 1, name: 'a' }])).countText).toBe('1 item');
  });

  it('says how many items will need ironing, singular and plural', () => {
    expect(L.viewModel(s).ironingNote).toBe('1 item will need ironing afterwards');
    const two = suggestion('x', [{ id: 1, name: 'a' }, { id: 2, name: 'b' }], [1, 2]);
    expect(L.viewModel(two).ironingNote).toBe('2 items will need ironing afterwards');
  });

  it('has no ironing note when nothing needs ironing', () => {
    expect(L.viewModel(suggestion('x', [{ id: 1, name: 'a' }])).ironingNote).toBeNull();
  });

  it('has the empty message the spec asks for', () => {
    expect(L.EMPTY_MESSAGE).toBe('Nothing to wash. Mark items dirty first.');
  });

  it('shows "Create all loads" only when there is more than one suggestion', () => {
    expect(L.showCreateAll([])).toBe(false);
    expect(L.showCreateAll([s])).toBe(false);
    expect(L.showCreateAll([s, s])).toBe(true);
  });

  it('builds the request for the existing create-load endpoint, as a copy', () => {
    const body = L.buildCreateRequest(s);
    expect(JSON.parse(JSON.stringify(body))).toEqual({ itemIds: [1, 2] });
    body.itemIds.push(99);
    expect(s.itemIds).toEqual([1, 2]);
  });
});

describe('SuggestedLoadsLogic errors', () => {
  const L = loadLogic();

  it.each([
    [0, 'Could not reach the server'],
    [400, 'Please check'],
    [401, 'session has expired'],
    [404, 'no longer exists'],
    [409, 'not allowed'],
    [500, 'error 500'],
  ])('status %s becomes a plain sentence, never JSON', (status, fragment) => {
    const text = L.describeFailure(status, '');
    expect(text).toContain(fragment);
    expect(text).not.toMatch(/[{}]|"error"/);
  });

  it('keeps the server sentence for a 400 and a 409', () => {
    expect(L.describeFailure(400, 'A load can only contain items from the same color group and fabric group')).toBe(
      'A load can only contain items from the same color group and fabric group.'
    );
    expect(L.describeFailure(409, 'Item 4 is already in load 2')).toBe('Item 4 is already in load 2.');
  });
});

describe('SuggestedLoadsLogic create all', () => {
  const L = loadLogic();
  const a = suggestion('Light / Regular', [{ id: 1, name: 'White tee' }, { id: 2, name: 'Cream shirt' }]);
  const b = suggestion('Dark / Heavy', [{ id: 3, name: 'Navy jeans' }]);
  const c = suggestion('Colored / Delicate', [{ id: 4, name: 'Blue wool jumper' }]);

  it('creates the loads one after another, never at the same time', async () => {
    let running = 0;
    let maxRunning = 0;
    const order: string[] = [];
    const create = async (s: any) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 5));
      order.push(s.label);
      running -= 1;
      return { id: order.length };
    };
    const outcomes = await L.createAll([a, b, c], create);
    expect(maxRunning).toBe(1);
    expect(order).toEqual(['Light / Regular', 'Dark / Heavy', 'Colored / Delicate']);
    expect(outcomes.every((o: any) => o.ok)).toBe(true);
  });

  it('keeps going after a failure and records it', async () => {
    const create = async (s: any) => {
      if (s === b) throw { status: 409, serverMessage: 'Item 3 is already in load 7' };
      return { id: 1 };
    };
    const outcomes = await L.createAll([a, b, c], create);
    expect(outcomes.map((o: any) => o.ok)).toEqual([true, false, true]);
    expect(outcomes[1]).toMatchObject({ status: 409, serverMessage: 'Item 3 is already in load 7' });
  });

  it('summarizes full success', () => {
    const sum = L.summarize([{ suggestion: a, ok: true }, { suggestion: b, ok: true }]);
    expect(sum.tone).toBe('success');
    expect(sum.message).toBe('Created 2 loads.');
    expect(sum.failed).toEqual([]);
  });

  it('uses the singular for one created load', () => {
    expect(L.summarize([{ suggestion: a, ok: true }]).message).toBe('Created 1 load.');
  });

  it('names each failed load, its items and the plain reason', () => {
    const sum = L.summarize([
      { suggestion: a, ok: true },
      { suggestion: b, ok: false, status: 409, serverMessage: 'Item 3 is already in load 7' },
      { suggestion: c, ok: false, status: 0, serverMessage: '' },
    ]);
    expect(sum.tone).toBe('error');
    expect(sum.message).toBe('Created 1 of 3 loads. 2 failed.');
    expect(sum.failed).toEqual([
      { label: 'Dark / Heavy', itemNames: ['Navy jeans'], reason: 'Item 3 is already in load 7.' },
      { label: 'Colored / Delicate', itemNames: ['Blue wool jumper'], reason: 'Could not reach the server. Check your connection and try again.' },
    ]);
    expect(sum.failed[0].reason).not.toMatch(/[{}]/);
  });

  it('says so when no load could be created', () => {
    const sum = L.summarize([{ suggestion: a, ok: false, status: 500, serverMessage: '' }]);
    expect(sum.tone).toBe('error');
    expect(sum.message).toBe('No loads were created. 1 failed.');
  });

  it('turns a failure into one readable line', () => {
    const line = L.failureLine({ label: 'Dark / Heavy', itemNames: ['Navy jeans', 'Black jeans'], reason: 'Item 3 is already in load 7.' });
    expect(line).toBe('Dark / Heavy (Navy jeans, Black jeans): Item 3 is already in load 7.');
  });
});
