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
  vm.runInNewContext(read('wear-log-logic.js'), sandbox);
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
    for (const id of ['logForm', 'modeChips', 'wornOn', 'itemPicker', 'outfitChoice', 'logButton']) {
      expect(html).toContain(`id="${id}"`);
    }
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
    expect(read('wear-log.css')).toMatch(/\.wear-pick-grid\[hidden\]\s*\{\s*display:\s*none/);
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

  it('shows square cropped thumbnails: up to 4 in a row, 3 on tablets, 2 on phones', () => {
    expect(css).toMatch(/\.wear-thumbs \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 160px\)\);/);
    expect(css).toMatch(/@media \(max-width: 1024px\) \{\s*\.wear-thumbs \{ grid-template-columns: repeat\(3, minmax\(0, 160px\)\); \}/);
    expect(css).toMatch(/@media \(max-width: 720px\) \{\s*\.wear-thumbs \{ grid-template-columns: repeat\(2, minmax\(0, 160px\)\); \}/);
    expect(css).toMatch(/\.wear-thumb-photo \{[^}]*aspect-ratio: 1;[^}]*border-radius: 8px;[^}]*object-fit: cover;/);
    expect(css).toMatch(/\.wear-thumb-name \{[^}]*text-align: center;[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/);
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
