import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the Wear Log page (frontend/wear-log.html, wear-log-logic.js, wear-log.js, wear-log.css).
// wear-log-logic.js holds the page's pure rules (request body, history filter, labels, error
// messages), so it runs here in a plain sandbox. wear-log.js only wires those rules to the DOM and API.
// Story IDs (US-W1 ...) are listed in docs/traceability-wearlog.md.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('items-logic.js'), sandbox);
  vm.runInContext(read('wear-log-logic.js'), sandbox);
  return sandbox.WearLogLogic;
}

// Objects made inside the sandbox have a different prototype, so compare plain copies.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('wear-log.html', () => {
  const html = read('wear-log.html');

  // US-W11: the page uses the shared shell, so it has the sidebar, theme toggle and login check.
  it('loads the shared theme, auth client and shell, in that order, in the head', () => {
    const head = html.slice(0, html.indexOf('<body'));
    const theme = head.indexOf('href="theme.css"');
    const auth = head.indexOf('<script src="auth.js"></script>');
    const shell = head.indexOf('<script src="shell.js"></script>');
    expect(theme).toBeGreaterThan(-1);
    expect(auth).toBeGreaterThan(theme);
    expect(shell).toBeGreaterThan(auth);
  });

  it('has the main area the shell wraps with the sidebar', () => {
    expect(html).toContain('<main class="main">');
  });

  // US-W1, US-W2, US-W3: one form to log items or a saved outfit, with an optional date.
  it('has the log form: mode chips, date, item picker, outfit picker and a log button', () => {
    for (const id of ['logForm', 'modeChips', 'itemsPanel', 'dateChips', 'pickedDate', 'categoryChips', 'itemPicker']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of ['selectionBar', 'barDate', 'barChips', 'barActions', 'summaryStatus', 'outfitPanel', 'wornOn', 'outfitChoice', 'logButton']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  // US-W14: the tiles use the full width; the bar with what is picked comes after them, and holds the log button.
  it('puts the bar after the grid, hidden to start with, with the log button inside it', () => {
    const items = html.slice(html.indexOf('id="itemsPanel"'), html.indexOf('id="outfitPanel"'));
    expect(items.indexOf('id="itemPicker"')).toBeGreaterThan(-1);
    expect(items.indexOf('id="selectionBar"')).toBeGreaterThan(items.indexOf('id="itemPicker"'));
    expect(items).toMatch(/<div class="wear-bar" id="selectionBar" hidden>/);
    expect(items.indexOf('id="logButton"')).toBeGreaterThan(items.indexOf('id="barChips"'));
  });

  it('has no right-hand panel any more', () => {
    expect(html).not.toMatch(/wear-panes|wear-summary|id="summaryList"|id="summaryDate"/);
  });

  // The bar's text is read out politely; it sits outside the bar, so it still speaks while the bar is hidden.
  it('announces what is picked in a polite live region, kept out of sight', () => {
    expect(html).toMatch(/<p class="wear-sr" id="summaryStatus" role="status" aria-live="polite"><\/p>/);
    const items = html.slice(html.indexOf('id="itemsPanel"'), html.indexOf('id="outfitPanel"'));
    expect(items).not.toContain('leave empty for today');
  });

  it('reveals the date input only for "Pick date": it starts hidden and has a name', () => {
    expect(html).toMatch(/<input id="pickedDate" type="date"[^>]*aria-label="Date you wore it"[^>]*hidden>/);
  });

  // US-W4, US-W5, US-W6, US-W7: stats and history each have their own section.
  it('has a section for each stat and for the history', () => {
    for (const id of ['mostWorn', 'leastWorn', 'weekly', 'historyChips', 'history']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  // The "Not worn in 90 days" card was removed from the page; three stat cards are left.
  it('shows exactly three stat cards and no "Not worn in 90 days" card', () => {
    expect(html.match(/class="wear-stat"/g)).toHaveLength(3);
    expect(html).not.toMatch(/Not worn in 90 days|id="notWorn"/);
    for (const file of ['wear-log.js', 'wear-log-logic.js']) {
      expect(read(file)).not.toMatch(/notWorn|lastWornLabel/);
    }
  });

  it('gives the three stat cards equal columns that fill the row, and one column on phones', () => {
    const css = read('wear-log.css');
    expect(css).toMatch(/\.wear-stats \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
    expect(css).toMatch(/@media \(max-width: 900px\) \{\s*\.wear-stats \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  it('loads the page logic before the page script', () => {
    expect(html.indexOf('wear-log-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('wear-log-logic.js')).toBeLessThan(html.indexOf('wear-log.js"'));
  });
});

describe('design tokens', () => {
  // The design spec: never hardcode a color, always use a var(--token).
  const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/;
  it.each(['wear-log.html', 'wear-log.js', 'wear-log-logic.js', 'wear-log.css'])('%s has no hardcoded hex color', (file) => {
    expect(read(file)).not.toMatch(HEX_COLOR);
  });

  it('wear-log.css only animates transform, opacity and colors', () => {
    expect(read('wear-log.css')).not.toMatch(/transition:[^;]*\b(width|height|top|left|margin|padding)\b/);
  });

  // Counts sit in rows, so the spec asks for tabular numbers.
  it('wear-log.css shows counts with tabular numbers', () => {
    expect(read('wear-log.css')).toMatch(/tabular-nums/);
  });

  // US-W2: in "Saved outfit" mode the item picker is hidden; its display: grid must not undo that.
  it('wear-log.css keeps the hidden item picker hidden', () => {
    expect(read('wear-log.css')).toMatch(/#itemsPanel\[hidden\][^{]*\{\s*display:\s*none/);
  });

  // Item names come from users, so the page never injects HTML.
  it('wear-log.js never uses innerHTML', () => {
    expect(read('wear-log.js')).not.toMatch(/innerHTML/);
  });
});

describe('WearLogLogic.buildLogRequest', () => {
  const logic = loadLogic();

  // US-W1: logging items sends their ids.
  it('sends the picked item ids when logging items', () => {
    expect(plain(logic.buildLogRequest({ mode: 'items', itemIds: [3, 1], outfitId: '', wornOn: '' }))).toEqual({
      itemIds: [3, 1],
    });
  });

  // US-W2: logging a saved outfit sends only the outfit id, never items too.
  it('sends only the outfit id when logging a saved outfit', () => {
    expect(plain(logic.buildLogRequest({ mode: 'outfit', itemIds: [3], outfitId: '7', wornOn: '' }))).toEqual({
      outfitId: 7,
    });
  });

  // US-W3: the date is optional; the server uses today when it is left out.
  it('adds the date only when one was chosen', () => {
    expect(plain(logic.buildLogRequest({ mode: 'items', itemIds: [1], outfitId: '', wornOn: '2026-11-20' }))).toEqual({
      itemIds: [1],
      wornOn: '2026-11-20',
    });
  });

  it('can be sent only when something is picked', () => {
    expect(logic.canSubmit({ mode: 'items', itemIds: [], outfitId: '' })).toBe(false);
    expect(logic.canSubmit({ mode: 'items', itemIds: [2], outfitId: '' })).toBe(true);
    expect(logic.canSubmit({ mode: 'outfit', itemIds: [2], outfitId: '' })).toBe(false);
    expect(logic.canSubmit({ mode: 'outfit', itemIds: [], outfitId: '4' })).toBe(true);
  });

  it('names the button after what will be logged', () => {
    expect(logic.submitLabel({ mode: 'items', itemIds: [], outfitId: '' })).toBe('Log what I wore');
    expect(logic.submitLabel({ mode: 'items', itemIds: [1], outfitId: '' })).toBe('Log 1 item');
    expect(logic.submitLabel({ mode: 'items', itemIds: [1, 2], outfitId: '' })).toBe('Log 2 items');
    expect(logic.submitLabel({ mode: 'outfit', itemIds: [], outfitId: '4' })).toBe('Log this outfit');
  });
});

// "Log what I wore", Pick items tab (US-W14).
describe('WearLogLogic date chips', () => {
  const logic = loadLogic();

  it('offers Today, Yesterday and Pick date', () => {
    expect(plain(logic.DATE_CHOICES)).toEqual([
      { key: 'today', label: 'Today' },
      { key: 'yesterday', label: 'Yesterday' },
      { key: 'pick', label: 'Pick date' },
    ]);
  });

  it('sends no date for Today, like the empty date box did', () => {
    expect(logic.dateValue('today', '2026-11-01', '2026-12-04')).toBe('');
  });

  it.each([
    ['2026-12-04', '2026-12-03'],
    ['2027-01-01', '2026-12-31'],
    ['2026-03-01', '2026-02-28'],
  ])('seen on %s, Yesterday is %s', (today, yesterday) => {
    expect(logic.dateValue('yesterday', '', today)).toBe(yesterday);
  });

  it('sends the picked date, and has no value until one is picked', () => {
    expect(logic.dateValue('pick', '2026-11-20', '2026-12-04')).toBe('2026-11-20');
    expect(logic.dateValue('pick', '', '2026-12-04')).toBeNull();
  });

  it('cannot be sent while "Pick date" has no date', () => {
    expect(logic.canSubmit({ mode: 'items', itemIds: [1], outfitId: '', wornOn: null })).toBe(false);
  });

  it.each([
    ['today', '', 'Today, Fri 4 Dec'],
    ['yesterday', '', 'Yesterday, Thu 3 Dec'],
    ['pick', '2026-11-20', 'Fri 20 Nov'],
    ['pick', '2025-12-04', 'Thu 4 Dec 2025'],
    ['pick', '', 'Pick a date'],
  ])('writes the heading for %s %s as "%s"', (choice, picked, heading) => {
    expect(logic.dateHeading(choice, picked, '2026-12-04')).toBe(heading);
  });
});

describe('WearLogLogic categories', () => {
  const logic = loadLogic();
  const items = (...categories: (string | undefined)[]) => categories.map((category, i) => ({ id: i + 1, category }));
  const labels = (list: unknown[]) => Array.from(logic.categoryFilters(list), (f: any) => f.label);

  it.each([
    ['tops', 'Tops'],
    [' SHOES ', 'Shoes'],
    ['t-shirt', 'Tops'],
    ['Jeans', 'Bottoms'],
    ['sneakers', 'Shoes'],
    ['blazer', 'Jackets'],
    ['dress', 'Dresses'],
    ['accessory', 'Accessories'],
    ['suit', 'Suit'],
    ['SCARF', 'Scarf'],
    ['', ''],
    [undefined, ''],
  ])('puts the category %j under "%s"', (category, group) => {
    expect(logic.categoryGroup(category)).toBe(group);
  });

  // The Outfits page has its own table of free-text categories; the two must not drift apart.
  it('groups every free-text category the Outfits page knows', () => {
    const source = read('outfits.js');
    const table = /const CATEGORY_SLOT = (\{[\s\S]*?\n\});/.exec(source)![1];
    const slots = vm.runInNewContext('(' + table + ')') as Record<string, string>;
    const groups: Record<string, string> = { top: 'Tops', bottom: 'Bottoms', outerwear: 'Jackets', shoes: 'Shoes' };
    for (const [category, slot] of Object.entries(slots)) {
      if (slot === 'full') continue; // dresses and suits are covered above
      expect([category, logic.categoryGroup(category)]).toEqual([category, groups[slot]]);
    }
  });

  it('offers All, then only the categories the user has, in the Closet order, then the others', () => {
    expect(labels(items('scarf', 'Accessories', 'sneakers', 'Tops', 'top', 'belt'))).toEqual([
      'All',
      'Tops',
      'Shoes',
      'Accessories',
      'Belt',
      'Scarf',
    ]);
    expect(labels([])).toEqual(['All']);
  });

  it('filters by the group, and All keeps everything', () => {
    const list = items('Tops', 't shirt', 'Shoes', '');
    const ids = (key: string) => Array.from(logic.filterByCategory(list, key), (item: any) => item.id);
    expect(ids('all')).toEqual([1, 2, 3, 4]);
    expect(ids('Tops')).toEqual([1, 2]);
    expect(ids('Shoes')).toEqual([3]);
  });
});

describe('WearLogLogic selection and summary', () => {
  const logic = loadLogic();
  const items = [
    { id: 1, name: 'white tee' },
    { id: 2, name: 'jeans' },
  ];

  it('ticks and unticks an item, keeping the order of picking and not changing the old list', () => {
    const before = [2];
    expect(plain(logic.toggleSelection(before, 1))).toEqual([2, 1]);
    expect(plain(logic.toggleSelection([2, 1], 2))).toEqual([1]);
    expect(before).toEqual([2]);
  });

  it('removes an item, and ignores one that is not picked', () => {
    expect(plain(logic.removeSelection([2, 1], 2))).toEqual([1]);
    expect(plain(logic.removeSelection([2, 1], 9))).toEqual([2, 1]);
  });

  it('forgets picked items that no longer exist', () => {
    expect(plain(logic.keepSelection([9, 2, 1], items))).toEqual([2, 1]);
  });

  it('lists the picked items in picking order, each with its remove label', () => {
    expect(plain(logic.summaryItems([2, 1], items))).toEqual([
      { id: 2, name: 'jeans', removeLabel: 'Remove jeans' },
      { id: 1, name: 'white tee', removeLabel: 'Remove white tee' },
    ]);
  });

  // The bar slides in with the first pick and away with the last one.
  it.each([
    [0, false],
    [1, true],
    [5, true],
  ])('with %i picked, the bar is visible: %s', (count, visible) => {
    expect(logic.barVisible(count)).toBe(visible);
  });

  it.each([
    [0, 'today', '', ''],
    [1, 'today', '', '1 item selected for today'],
    [3, 'today', '', '3 items selected for today'],
    [2, 'yesterday', '', '2 items selected for yesterday'],
    [2, 'pick', '2026-11-20', '2 items selected for Fri 20 Nov'],
    [2, 'pick', '2025-12-04', '2 items selected for Thu 4 Dec 2025'],
    [2, 'pick', '', '2 items selected'],
  ])('with %i picked on %s %s, announces "%s"', (count, choice, picked, text) => {
    expect(logic.selectionAnnouncement(count, choice, picked, '2026-12-04')).toBe(text);
  });

  it('writes the date in words for the bar, and the button follows the count', () => {
    expect(logic.dateHeading('today', '', '2026-12-06')).toBe('Today, Sun 6 Dec');
    expect(logic.dateHeading('yesterday', '', '2026-12-06')).toBe('Yesterday, Sat 5 Dec');
    const label = (count: number) => logic.submitLabel({ mode: 'items', itemIds: Array.from({ length: count }, (_, i) => i), outfitId: '' });
    expect([0, 1, 2, 3].map(label)).toEqual(['Log what I wore', 'Log 1 item', 'Log 2 items', 'Log 3 items']);
  });
});

describe('Pick items layout (page wiring)', () => {
  const js = read('wear-log.js');
  const css = read('wear-log.css');
  const html = read('wear-log.html');
  const rule = (selector: string) => {
    const found = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(css);
    expect(found).not.toBeNull();
    return found![1];
  };

  it('wires the pure helpers', () => {
    for (const call of ['L.dateValue(', 'L.dateHeading(', 'L.categoryFilters(', 'L.filterByCategory(']) {
      expect(js).toContain(call);
    }
    for (const call of ['L.toggleSelection(', 'L.removeSelection(', 'L.keepSelection(', 'L.summaryItems(']) {
      expect(js).toContain(call);
    }
    for (const call of ['L.barVisible(', 'L.selectionAnnouncement(']) {
      expect(js).toContain(call);
    }
  });

  // A button toggles with click, Space and Enter on its own.
  it('makes every tile a button with the checkbox role and aria-checked', () => {
    expect(js).toMatch(/h\('button', 'wear-pick'\)/);
    expect(js).toMatch(/\.type = 'button';/);
    expect(js).toContain("setAttribute('role', 'checkbox')");
    expect(js).toContain("setAttribute('aria-checked', ");
    expect(css).toMatch(/\.wear-pick\[aria-checked="true"\] \.wear-pick-photo \{[^}]*var\(--accent\)/);
    expect(css).toMatch(/\.wear-pick\[aria-checked="true"\] \.wear-pick-check \{/);
  });

  it('shares one photo rule between the picker and the history, with the Closet icon tile', () => {
    expect(js.match(/ItemPhoto\.image\(/g)).toHaveLength(1);
    expect(js.match(/photoNode\(item, /g)!.length).toBeGreaterThanOrEqual(3);
  });

  it('gives each remove button its label and the success path clears the picks', () => {
    expect(js).toContain("setAttribute('aria-label', entry.removeLabel)");
    expect(js).toMatch(/view\.selected = \[\];/);
    expect(js).toMatch(/view\.date = 'today';/);
    expect(js).toMatch(/el\.logButton\.disabled = view\.busy \|\|/);
  });

  it('has no code or styles left for the right-hand panel', () => {
    expect(js + css).not.toMatch(/wear-panes|wear-summary|wear-selected|summaryList|summaryDate|summaryText/);
  });

  // The grid uses the whole panel: 6 per row on wide screens, 4 on tablets, 3 on phones.
  // Columns share the leftover width, so every row ends flush with the panel; 3 per row on phones.
  it('fills the width: auto-fill columns of at least --thumb-size, 12px apart in a row and 14px between rows', () => {
    const grid = rule('.wear-pick-grid');
    expect(grid).toMatch(/display: grid;/);
    expect(grid).toMatch(/grid-template-columns: repeat\(auto-fill, minmax\(var\(--thumb-size\), 1fr\)\);/);
    expect(grid).toMatch(/gap: 14px 12px;/);
    expect(css).toMatch(/@media \(max-width: 720px\) \{\s*\.wear-pick-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
    expect(css).not.toMatch(/@media \(max-width: 1024px\) \{\s*\.wear-pick-grid/);
    expect(grid).not.toMatch(/max-height|overflow|margin|min-height/);
  });

  it('keeps the vertical space tight: no minimum height, and the bar follows the grid directly', () => {
    expect(css).not.toMatch(/min-height/);
    expect(rule('.wear-bar')).toMatch(/margin-top: 14px;/);
    expect(rule('.wear-toolbar')).toMatch(/margin-bottom: 14px;/);
  });

  it('keeps the photo of a tile at the top of the tile and square, like the History thumbnails', () => {
    expect(rule('.wear-pick')).toMatch(/display: flex;\s*flex-direction: column;\s*justify-content: flex-start;/);
    expect(css).toMatch(/\.wear-thumb-photo,\s*\.wear-pick-photo \{[^}]*width: 100%;[^}]*aspect-ratio: 1;/);
  });

  it('draws no card around a tile, and no movement on hover', () => {
    const tile = rule('.wear-pick');
    expect(tile).toMatch(/padding: 0;/);
    expect(tile).toMatch(/border: 0;/);
    expect(tile).toMatch(/background: transparent;/);
    expect(tile).not.toMatch(/border-radius|box-shadow|transform/);
    expect(css).not.toMatch(/\.wear-pick:hover \{[^}]*transform/);
  });

  it('writes the name in 14px/600 on one line, and "category · color" in 12px muted, under the photo', () => {
    expect(rule('.wear-pick-name')).toMatch(/white-space: nowrap;[^}]*text-overflow: ellipsis;[^}]*font-size: 14px;[^}]*font-weight: 600;/);
    expect(rule('.wear-pick-meta')).toMatch(/font-size: 12px;[^}]*color: var\(--muted\);/);
    expect(js).toMatch(/tile\.title = item\.name;/);
  });

  it('marks the picked photo with a 2px accent outline, dims it on hover and rings it for the keyboard', () => {
    expect(css).toMatch(/\.wear-pick\[aria-checked="true"\] \.wear-pick-photo \{[^}]*0 0 0 2px var\(--accent\)/);
    expect(css).toMatch(/\.wear-pick:hover \.wear-pick-photo \{[^}]*opacity: 0\.\d+;/);
    expect(css).toMatch(/\.wear-pick:focus-visible \.wear-pick-photo \{[^}]*outline: 3px solid var\(--accent\);/);
    expect(rule('.wear-pick-check')).toMatch(/top: 6px;[^}]*right: 6px;[^}]*border-radius: 50%;/);
  });

  it('uses the History icon tile for items with no photo or a broken one', () => {
    expect(js).toMatch(/ItemPhoto\.tile\(item\.category, className \+ ' wear-icon-tile', item\.name\)/);
    expect(js).toMatch(/photoNode\(item, 'wear-pick-photo'\)/);
    expect(js).toMatch(/photoNode\(item, 'wear-thumb-photo'\)/);
  });

  // ---------- The bar ----------
  it('has a bar that is sticky at the bottom, with the date, the chips and the button in a row', () => {
    const bar = rule('.wear-bar');
    expect(bar).toMatch(/position: sticky;/);
    expect(bar).toMatch(/bottom: 16px;/);
    expect(bar).toMatch(/display: flex;/);
    expect(bar).toMatch(/background: var\(--surface\);/);
    expect(rule('.wear-bar-date')).toMatch(/flex: none;/);
    expect(rule('.wear-chips')).toMatch(/flex: 1 1 auto;[^}]*min-width: 0;[^}]*overflow-x: auto;/);
    expect(rule('.wear-bar-actions')).toMatch(/flex: none;/);
  });

  it('slides up and fades in over 160ms with transform and opacity only, and respects reduced motion', () => {
    expect(rule('.wear-bar')).toMatch(/transform: translateY\(16px\);[^}]*opacity: 0;/);
    expect(rule('.wear-bar')).toMatch(/transition: transform 160ms ease-out, opacity 160ms ease-out;/);
    expect(rule('.wear-bar.is-visible')).toMatch(/transform: none;[^}]*opacity: 1;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.wear-bar \{ transition: none; \}/);
    expect(js).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(js).toContain("classList.toggle('is-visible'");
    expect(js).toContain('transitionend');
  });

  it('shows or hides the bar by the number picked, and leaves no empty box', () => {
    expect(js).toMatch(/L\.barVisible\(picked\.length\)/);
    expect(css).toMatch(/\.wear-bar\[hidden\][^{]*\{ display: none; \}/);
  });

  it('is full width on phones with room for the safe area, and the button never leaves the bar', () => {
    expect(css).toMatch(/@media \(max-width: 720px\) \{[^@]*\.wear-bar \{[^}]*flex-wrap: wrap;[^}]*env\(safe-area-inset-bottom\)/);
    expect(css).toMatch(/\.wear-bar \.btn \{[^}]*white-space: nowrap;/);
  });

  it('puts the log button in the bar for items and under the outfit fields for a saved outfit', () => {
    expect(js).toMatch(/\(mode === 'outfit' \? el\.outfitPanel : el\.barActions\)\.appendChild\(el\.logButton\);/);
  });
});

describe('WearLogLogic history', () => {
  const logic = loadLogic();
  const week = { weekStart: '2026-11-23', weekEnd: '2026-11-29' };
  const logs = [
    { id: 3, itemIds: [1, 2], wornOn: '2026-11-27' },
    { id: 2, itemIds: [1], wornOn: '2026-11-23' },
    { id: 1, itemIds: [2], wornOn: '2026-11-22' },
  ];

  // US-W7: the history can be filtered with pill chips.
  it('offers All, This week and Earlier filters', () => {
    expect(Array.from(logic.HISTORY_FILTERS, (f: any) => f.key)).toEqual(['all', 'week', 'earlier']);
  });

  it.each([
    ['all', [3, 2, 1]],
    ['week', [3, 2]],
    ['earlier', [1]],
  ])('the %s filter keeps logs %j', (filter, ids) => {
    expect(logic.filterHistory(logs, filter, week).map((log: any) => log.id)).toEqual(ids);
  });

  it('does not change the list it is given', () => {
    const copy = logs.map((log) => ({ ...log }));
    logic.filterHistory(logs, 'week', week);
    expect(logs).toEqual(copy);
  });

});

// History: one block per day with item photos (US-W13).
describe('WearLogLogic history blocks', () => {
  const logic = loadLogic();
  const items = [
    { id: 1, name: 'white tee', category: 'Tops', photoUrl: 'https://x.test/tee.png' },
    { id: 2, name: 'jeans', category: 'Bottoms' },
    { id: 3, name: 'adidas', category: 'Shoes', photoUrl: '' },
  ];

  it('lists the thumbnails of a day: name, category and photo link', () => {
    expect(plain(logic.thumbnailList([1, 2, 3], items))).toEqual([
      { name: 'white tee', category: 'Tops', photoUrl: 'https://x.test/tee.png' },
      { name: 'jeans', category: 'Bottoms', photoUrl: '' },
      { name: 'adidas', category: 'Shoes', photoUrl: '' },
    ]);
  });

  it('still shows an item that was deleted after it was worn', () => {
    expect(plain(logic.thumbnailList([5], []))).toEqual([{ name: 'Removed item', category: '', photoUrl: '' }]);
  });

  it('makes one block per day, newest first', () => {
    const logs = [
      { id: 1, itemIds: [2], wornOn: '2026-11-30' },
      { id: 2, itemIds: [1, 3], wornOn: '2026-12-04' },
    ];
    const days = logic.groupByDay(logs, items);
    expect(plain(days.map((d: any) => [d.date, d.items.map((i: any) => i.name)]))).toEqual([
      ['2026-12-04', ['white tee', 'adidas']],
      ['2026-11-30', ['jeans']],
    ]);
  });

  it('merges two logs of the same day and lists a repeated item once', () => {
    const logs = [
      { id: 2, itemIds: [2, 1], wornOn: '2026-12-04' },
      { id: 1, itemIds: [1], wornOn: '2026-12-04' },
    ];
    const days = logic.groupByDay(logs, items);
    expect(days).toHaveLength(1);
    expect(plain(days[0].items.map((item: any) => item.name))).toEqual(['jeans', 'white tee']);
  });

  it('gives no blocks for no logs, and does not change the list it is given', () => {
    expect(plain(logic.groupByDay([], items))).toEqual([]);
    const logs = [
      { id: 1, itemIds: [2], wornOn: '2026-11-30' },
      { id: 2, itemIds: [1], wornOn: '2026-12-04' },
    ];
    const copy = JSON.parse(JSON.stringify(logs));
    logic.groupByDay(logs, items);
    expect(logs).toEqual(copy);
  });

  it.each([
    ['2026-12-04', 'Fri 4 Dec'],
    ['2026-01-01', 'Thu 1 Jan'],
    ['2026-11-29', 'Sun 29 Nov'],
  ])('writes %s as "%s"', (date, label) => {
    expect(logic.dayLabel(date)).toBe(label);
  });

  it.each([
    ['2026-12-04', '2026-12-04', 4, 'Today \u00b7 4 items'],
    ['2026-12-03', '2026-12-04', 2, 'Yesterday \u00b7 2 items'],
    ['2026-12-02', '2026-12-04', 2, '2 items'],
    ['2026-12-31', '2027-01-01', 1, 'Yesterday \u00b7 1 item'],
    ['2026-02-28', '2026-03-01', 1, 'Yesterday \u00b7 1 item'],
  ])('under %s, seen on %s with %i worn, writes "%s"', (date, today, count, text) => {
    // The number and its word are joined by a non-breaking space, so the narrow column wraps after the dot.
    expect(logic.dayMeta(date, today, count)).toBe(text.replace(/ (items?)$/, ' $1'));
  });
});

describe('wear history photo blocks (page wiring)', () => {
  const js = read('wear-log.js');
  const css = read('wear-log.css');

  it('wires the pure helpers, with the ISO date as the tooltip of the date', () => {
    for (const call of ['L.groupByDay(', 'L.dayLabel(', 'L.dayMeta(', 'L.filterHistory(']) {
      expect(js).toContain(call);
    }
    expect(js).toMatch(/date\.title = day\.date;/);
    expect(js).toContain("emptyRow(data.logs.length ? 'No wears in this period.' : 'Nothing logged yet.')");
  });

  it('loads photos lazily, swaps a broken one for the icon tile and shows the full name on hover', () => {
    expect(js).toContain('lazy: true');
    expect(js).toMatch(/replaceWith\(/);
    expect(js).toMatch(/\.title = item\.name;/);
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it('no longer has expandable rows', () => {
    expect(js + css + read('wear-log-logic.js')).not.toMatch(/wear-day-toggle|wear-chevron|isDayOpen|previewText/);
  });

  it('separates days with a thin line only: no boxes around a day', () => {
    const day = /\.wear-day \{([^}]*)\}/.exec(css)![1];
    expect(day).toMatch(/grid-template-columns: 88px minmax\(0, 1fr\);/);
    expect(day).toMatch(/border-bottom: 1px solid var\(--border\);/);
    expect(day).not.toMatch(/border-radius|box-shadow|background|border: /);
  });

  // The size, radius and fill of a thumbnail are defined once and shared with the tiles of the log form.
  it('sizes the thumbnails from the shared --thumb-size: up to 4 in a row, 3 on tablets, 2 on phones', () => {
    expect(css).toMatch(/:root \{[^}]*--thumb-size: 140px;[^}]*--thumb-radius: 8px;/);
    expect(css).toMatch(/@media \(max-width: 720px\) \{\s*:root \{ --thumb-size: 96px; \}/);
    expect(css).toMatch(/\.wear-thumbs \{[^}]*grid-template-columns: repeat\(4, minmax\(0, var\(--thumb-size\)\)\);/);
    expect(css).toMatch(/\.wear-thumbs \{[^}]*justify-content: start;/);
    expect(css).toMatch(/@media \(max-width: 1024px\) \{\s*\.wear-thumbs \{ grid-template-columns: repeat\(3, minmax\(0, var\(--thumb-size\)\)\); \}/);
    expect(css).toMatch(/@media \(max-width: 720px\) \{\s*\.wear-thumbs \{ grid-template-columns: repeat\(2, minmax\(0, var\(--thumb-size\)\)\); \}/);
    expect(css).not.toMatch(/minmax\(0, 1[0-9][0-9]px\)/);
  });

  it('draws the History thumbnails and the form tiles with one shared photo rule and one icon-tile tint', () => {
    expect(css).toMatch(
      /\.wear-thumb-photo,\s*\.wear-pick-photo \{[^}]*aspect-ratio: 1;[^}]*border-radius: var\(--thumb-radius\);[^}]*object-fit: cover;[^}]*background: var\(--nav-hover\);/
    );
    expect(css).toMatch(/\.wear-icon-tile \{[^}]*background: var\(--accent-soft-bg\);[^}]*color: var\(--accent-soft-fg\);/);
    // Neither places its own size, radius or fill again: each is written once in the whole file.
    expect(css).not.toMatch(/\.wear-pick \.wear-icon-tile/);
    expect(css.match(/aspect-ratio: 1;/g)).toHaveLength(1);
    expect(css.match(/border-radius: var\(--thumb-radius\);/g)).toHaveLength(1);
  });
});

describe('WearLogLogic labels', () => {
  const logic = loadLogic();

  // US-W4: counts read naturally.
  it('says "time" for one wear and "times" otherwise', () => {
    expect(logic.timesLabel(0)).toBe('0 times');
    expect(logic.timesLabel(1)).toBe('1 time');
    expect(logic.timesLabel(5)).toBe('5 times');
  });
});

describe('WearLogLogic.describeError', () => {
  const logic = loadLogic();

  // US-W9: clear messages for 400, 401, 403, 404 and network or server failures.
  it('400 keeps the server sentence (invalid or future date)', () => {
    expect(logic.describeError(400, 'Date must be a real date written as YYYY-MM-DD', 'log')).toBe(
      'Date must be a real date written as YYYY-MM-DD.'
    );
    expect(logic.describeError(400, 'You cannot log a wear in the future', 'log')).toBe(
      'You cannot log a wear in the future.'
    );
  });

  it('400 without a server sentence asks to check the date and the selection', () => {
    expect(logic.describeError(400, '', 'log')).toMatch(/check the date/i);
  });

  it('401 says the session expired', () => {
    expect(logic.describeError(401, '', 'log')).toMatch(/session has expired/i);
  });

  // US-W10: someone else's clothes cannot be logged.
  it('403 says only your own clothes can be logged', () => {
    expect(logic.describeError(403, 'You cannot log another user’s item', 'log')).toMatch(/your own clothes/i);
  });

  it('404 says the item or outfit no longer exists and the page was refreshed', () => {
    expect(logic.describeError(404, 'Item 9 not found', 'log')).toMatch(/no longer exists.*refreshed/i);
  });

  it('a server error mentions the status code', () => {
    expect(logic.describeError(500, '', 'load')).toMatch(/500/);
  });

  it('no status at all means the server could not be reached', () => {
    expect(logic.describeError(0, '', 'load')).toMatch(/could not reach the server/i);
  });
});
