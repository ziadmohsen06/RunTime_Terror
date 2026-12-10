import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the weak-item highlight on the Outfits page (frontend/outfits.html, outfits-logic.js,
// outfits.js). outfits-logic.js holds the pure rules (which rules are weak, the reason sentences,
// when a highlight clears), so it runs here in a plain sandbox. outfits.js only wires them to the DOM.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('outfits-logic.js'), sandbox);
  return sandbox.OutfitsLogic;
}

const item = (id: number, name: string, season = 'Summer') => ({ id, name, season, category: 'Shirts', color: 'red' });
const context = { occasion: 'casual', season: 'winter' };

describe('OutfitsLogic.weakParts', () => {
  const L = loadLogic();

  it('returns the lowest rule below 100', () => {
    const breakdown = [
      { rule: 'occasion', score: 100, weakItemIds: [] },
      { rule: 'season', score: 75, weakItemIds: [4] },
      { rule: 'color', score: 100, weakItemIds: [] },
    ];
    expect(L.weakParts(breakdown).map((part: any) => part.rule)).toEqual(['season']);
  });

  it('treats every tied lowest rule as weak, in the server order', () => {
    const breakdown = [
      { rule: 'occasion', score: 50, weakItemIds: [1] },
      { rule: 'season', score: 75, weakItemIds: [2] },
      { rule: 'color', score: 50, weakItemIds: [3] },
    ];
    expect(L.weakParts(breakdown).map((part: any) => part.rule)).toEqual(['occasion', 'color']);
  });

  it('returns nothing when every rule is 100%', () => {
    expect(L.weakParts([{ rule: 'season', score: 100, weakItemIds: [] }])).toEqual([]);
    expect(L.weakParts([])).toEqual([]);
  });
});

describe('OutfitsLogic.summaryLine', () => {
  const L = loadLogic();

  it('names the weakest rule and says the highlighted items pull it down', () => {
    expect(L.summaryLine([{ rule: 'season', score: 75 }])).toBe('Weakest: Season 75%. The highlighted items pull it down.');
  });

  it('names every tied rule', () => {
    expect(L.summaryLine([{ rule: 'occasion', score: 50 }, { rule: 'color', score: 50 }])).toBe(
      'Weakest: Occasion 50% and Color 50%. The highlighted items pull it down.'
    );
  });
});

describe('OutfitsLogic.reasonFor', () => {
  const L = loadLogic();
  const items = [item(1, 'Jeans'), item(2, 'Red shirt'), item(3, 'Green coat', 'winter')];

  it('says which season the item was made for', () => {
    expect(L.reasonFor({ rule: 'season' }, items[2], items, context)).toBe('Season: Winter piece');
    expect(L.reasonFor({ rule: 'season' }, items[0], items, context)).toBe('Season: Summer piece');
  });

  it('says the item is not a piece for the chosen occasion', () => {
    expect(L.reasonFor({ rule: 'occasion' }, items[0], items, context)).toBe('Occasion: not a casual piece');
  });

  it('names the item it clashes with, from the failing pairs', () => {
    const part = { rule: 'color', weakPairs: [[2, 1]] };
    expect(L.reasonFor(part, items[1], items, context)).toBe('Color: clashes with Jeans');
    expect(L.reasonFor(part, items[0], items, context)).toBe('Color: clashes with Red shirt');
  });

  it('lists several clashes in plain words', () => {
    const part = { rule: 'color', weakPairs: [[1, 2], [1, 3]] };
    expect(L.reasonFor(part, items[0], items, context)).toBe('Color: clashes with Red shirt and Green coat');
  });

  it('still gives a sentence for a rule it does not know', () => {
    expect(L.reasonFor({ rule: 'fabric' }, items[0], items, context)).toBe('Fabric: pulls this score down');
  });
});

describe('OutfitsLogic.highlightsFor', () => {
  const L = loadLogic();
  const items = [item(1, 'Jeans'), item(2, 'Red shirt'), item(3, 'Green coat', 'winter')];

  it('marks the culprit items of the weakest rule with their reason', () => {
    const breakdown = [
      { rule: 'season', score: 67, weakItemIds: [1, 2] },
      { rule: 'color', score: 100, weakItemIds: [] },
    ];
    expect(L.highlightsFor(breakdown, items, context)).toEqual([
      { itemId: 1, reasons: ['Season: Summer piece'] },
      { itemId: 2, reasons: ['Season: Summer piece'] },
    ]);
  });

  it('gathers the reasons of tied rules on the same item', () => {
    const breakdown = [
      { rule: 'occasion', score: 67, weakItemIds: [1] },
      { rule: 'season', score: 67, weakItemIds: [1, 2] },
    ];
    expect(L.highlightsFor(breakdown, items, context)).toEqual([
      { itemId: 1, reasons: ['Occasion: not a casual piece', 'Season: Summer piece'] },
      { itemId: 2, reasons: ['Season: Summer piece'] },
    ]);
  });

  it('ignores rules that are not weak, and old responses without weakItemIds', () => {
    expect(L.highlightsFor([{ rule: 'season', score: 100, weakItemIds: [1] }], items, context)).toEqual([]);
    expect(L.highlightsFor([{ rule: 'season', score: 50 }], items, context)).toEqual([]);
  });
});

describe('OutfitsLogic.onlyInPicker', () => {
  const L = loadLogic();

  it('quietly skips culprits that are not in the picker', () => {
    const highlights = [{ itemId: 1, reasons: ['a'] }, { itemId: 2, reasons: ['b'] }];
    expect(L.onlyInPicker(highlights, [2, 9])).toEqual([{ itemId: 2, reasons: ['b'] }]);
  });
});

describe('OutfitsLogic.afterEvent (when a highlight clears)', () => {
  const L = loadLogic();
  const highlights = [{ itemId: 1, reasons: ['a'] }, { itemId: 2, reasons: ['b'] }];

  it.each(['dismiss', 'change-items', 'save', 'occasion-change', 'season-change'])('clears everything on %s', (type) => {
    expect(L.afterEvent(highlights, { type })).toEqual([]);
  });

  it('clears only the item that was unticked', () => {
    expect(L.afterEvent(highlights, { type: 'untick', itemId: 1 })).toEqual([{ itemId: 2, reasons: ['b'] }]);
  });

  it('ignores unticking an item that is not highlighted, and unknown events', () => {
    expect(L.afterEvent(highlights, { type: 'untick', itemId: 7 })).toEqual(highlights);
    expect(L.afterEvent(highlights, { type: 'something-else' })).toEqual(highlights);
  });

  it('does not change the list it was given', () => {
    L.afterEvent(highlights, { type: 'untick', itemId: 1 });
    expect(highlights).toHaveLength(2);
  });
});

describe('outfits.html and outfits.js wiring', () => {
  const html = read('outfits.html');
  const js = read('outfits.js');

  it('loads outfits-logic.js before outfits.js', () => {
    expect(html.indexOf('outfits-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('outfits-logic.js')).toBeLessThan(html.indexOf('outfits.js'));
  });

  it('has a polite status line with a Dismiss button above the picker', () => {
    const note = html.slice(html.indexOf('id="weakNote"'), html.indexOf('id="itemChoices"'));
    expect(html.indexOf('id="weakNote"')).toBeGreaterThan(-1);
    expect(note).toMatch(/role="status"/);
    expect(note).toMatch(/id="weakDismiss"[^>]*>Dismiss</);
    expect(html.indexOf('id="weakNote"')).toBeLessThan(html.indexOf('id="itemChoices"'));
  });

  it('starts hidden so a card without a weak part shows nothing', () => {
    expect(html).toMatch(/id="weakNote"[^>]*hidden/);
  });

  it('uses the logic helpers, not its own copies', () => {
    expect(js).toMatch(/OutfitsLogic\.highlightsFor\(/);
    expect(js).toMatch(/OutfitsLogic\.onlyInPicker\(/);
    expect(js).toMatch(/OutfitsLogic\.afterEvent\(/);
    expect(js).toMatch(/OutfitsLogic\.summaryLine\(/);
  });

  it('describes each marked item with aria-describedby and shows an icon and text, not colour alone', () => {
    expect(js).toMatch(/setAttribute\('aria-describedby'/);
    expect(js).toMatch(/weak-icon/);
    expect(js).toMatch(/weak-reason/);
  });

  it('clears the highlight on dismiss, unticking, a new card, saving, and changing occasion or season', () => {
    for (const type of ['dismiss', 'untick', 'change-items', 'save', 'occasion-change', 'season-change']) {
      expect(js).toContain(`'${type}'`);
    }
  });

  it('builds no HTML from strings', () => {
    expect(js + html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it('styles the highlight with the same amber tokens as the badge and the bar, with no hex colours', () => {
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    const weakCss = style.split('\n').filter((line) => /weak-(note|reason|icon)|is-weak/.test(line)).join('\n');
    expect(weakCss).toMatch(/var\(--status-dirty-fg\)/);
    expect(weakCss).toMatch(/var\(--status-dirty-bg\)/);
    expect(weakCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(style).toMatch(/\.item-choice\.is-weak/);
  });

  it('adds no animation of its own to the highlight', () => {
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    const weakCss = style.split('\n').filter((line) => /weak-(note|reason|icon)|is-weak/.test(line)).join('\n');
    expect(weakCss).not.toMatch(/animation|@keyframes/);
  });
});
