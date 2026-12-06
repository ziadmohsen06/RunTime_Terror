import fs from 'fs';
import path from 'path';
import vm from 'vm';

// Tests for the Ironing page (frontend/ironing.html, ironing-logic.js, ironing.js, ironing.css).
// ironing-logic.js holds the page's pure rules (how a task is shown, labels, error messages), so it
// runs here in a plain sandbox. ironing.js only wires those rules to the DOM and the API.
// Story IDs (US-C1 ...) are listed in docs/traceability-ironing-accounts.md.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('ironing-logic.js'), sandbox);
  return sandbox.IroningLogic;
}

// Objects made inside the sandbox have a different prototype, so compare plain copies.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('ironing.html', () => {
  let html = '';
  beforeAll(() => {
    html = read('ironing.html');
  });

  // US-C7: the page uses the shared shell, so it has the sidebar, theme toggle and login check.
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

  // US-C1, US-C2, US-C3: one list of waiting items, a count, and a place for messages.
  it('has the queue, the count, the empty and loading state, the message area and a refresh button', () => {
    for (const id of ['queue', 'queueCount', 'queueState', 'notice', 'refreshButton']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('loads the page logic before the page script', () => {
    expect(html.indexOf('ironing-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('ironing-logic.js')).toBeLessThan(html.indexOf('ironing.js"'));
  });
});

describe('design tokens', () => {
  // The design spec: never hardcode a color, always use a var(--token).
  const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/;
  it.each(['ironing.html', 'ironing.js', 'ironing-logic.js', 'ironing.css'])('%s has no hardcoded hex color', (file) => {
    expect(read(file)).not.toMatch(HEX_COLOR);
  });

  it('ironing.css only animates transform, opacity and colors', () => {
    expect(read('ironing.css')).not.toMatch(/transition:[^;]*\b(width|height|top|left|margin|padding)\b/);
  });

  // The temperature sits in a row of cards, so the spec asks for tabular numbers.
  it('ironing.css shows temperatures with tabular numbers', () => {
    expect(read('ironing.css')).toMatch(/tabular-nums/);
  });

  // The empty state and the notice use [hidden]; a display rule must not undo it.
  it('ironing.css keeps hidden elements hidden', () => {
    expect(read('ironing.css')).toMatch(/\[hidden\]\s*\{\s*display:\s*none/);
  });
});

describe('ironing.js', () => {
  let js = '';
  beforeAll(() => {
    js = read('ironing.js');
  });

  // Item names come from users, so the page never injects HTML.
  it('never uses innerHTML', () => {
    expect(js).not.toMatch(/innerHTML/);
  });

  // US-C6, US-C5: every call carries the token, and a 401 sends the person to log in.
  it('calls the API through authFetch, never plain fetch', () => {
    expect(js).toContain('authFetch(');
    expect(js).not.toMatch(/(?<![\w.])fetch\(/);
  });

  // US-C1, US-C3: the two endpoints of the ironing API.
  it('reads the queue from /ironing and marks an item through /ironing/items/:id/ironed', () => {
    expect(js).toContain("'/ironing'");
    expect(js).toMatch(/\/ironing\/items\/\$\{[^}]+\}\/ironed/);
  });

  // US-C7: the "Ironing" colors come from the shared status helper, not from this page.
  it('shows the item status with the shared status chip', () => {
    expect(js).toContain('Shell.statusChip');
  });
});

describe('IroningLogic.describeTask', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  const linen = {
    item: { id: 3, name: 'Linen Shirt', category: 'top', color: 'white', fabric: 'linen', status: 'ironing' },
    temperature: 230,
    notes: ['Use steam'],
  };

  // US-C1: each waiting item shows its name, what it is, and the temperature to iron it at.
  it('turns a queue task into what the card shows', () => {
    expect(plain(logic.describeTask(linen))).toEqual({
      id: 3,
      name: 'Linen Shirt',
      details: 'top, white, linen',
      category: 'top', // for the icon shown when the item has no photo
      photoUrl: undefined, // JSON drops undefined, so this key is absent in the plain copy
      temperature: '230 °C',
      heat: 'High heat',
      notes: ['Use steam'],
    });
  });

  // US-C2: the care notes of the fabric are shown as they come from the Decorator chain.
  it('keeps the care notes in their order', () => {
    const silk = { ...linen, temperature: 110, notes: ['Use steam', 'Use the low heat setting'] };
    expect(plain(logic.describeTask(silk)).notes).toEqual(['Use steam', 'Use the low heat setting']);
  });

  it('says so when a fabric has no special care notes', () => {
    expect(plain(logic.describeTask({ ...linen, notes: [] })).notes).toEqual(['No special care needed']);
  });

  it('does not change the task it is given', () => {
    const copy = JSON.parse(JSON.stringify(linen));
    logic.describeTask(linen);
    expect(linen).toEqual(copy);
  });
});

describe('IroningLogic labels', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-C1: a number alone is hard to judge, so each temperature also has a heat level.
  it.each([
    [90, 'Low heat'],
    [110, 'Low heat'],
    [150, 'Medium heat'],
    [200, 'High heat'],
    [230, 'High heat'],
  ])('%i °C is %s', (temperature, level) => {
    expect(logic.heatLevel(temperature)).toBe(level);
  });

  it('writes a temperature with the unit', () => {
    expect(logic.temperatureLabel(150)).toBe('150 °C');
  });

  it('counts the waiting items', () => {
    expect(logic.queueSummary(0)).toBe('Nothing is waiting to be ironed.');
    expect(logic.queueSummary(1)).toBe('1 item waiting');
    expect(logic.queueSummary(4)).toBe('4 items waiting');
  });

  // US-C3: the person is told the item is back in the closet.
  it('confirms that an item is ironed and back in the closet', () => {
    expect(logic.ironedMessage('Linen Shirt')).toBe('Linen Shirt is ironed and back in your closet.');
  });

  it('explains the empty queue', () => {
    expect(logic.EMPTY_MESSAGE).toMatch(/nothing to iron right now/i);
  });
});

describe('IroningLogic.describeError', () => {
  let logic: any;
  beforeAll(() => {
    logic = loadLogic();
  });

  // US-C5: clear messages for 400, 401, 403, 404, 409 and network or server failures.
  it('400 keeps the server sentence', () => {
    expect(logic.describeError(400, 'itemId must be a positive integer', 'mark')).toBe(
      'itemId must be a positive integer.'
    );
  });

  it('400 without a server sentence asks to refresh and try again', () => {
    expect(logic.describeError(400, '', 'mark')).toMatch(/refresh/i);
  });

  it('401 says the session expired', () => {
    expect(logic.describeError(401, '', 'load')).toMatch(/session has expired/i);
  });

  // US-C6: someone else's clothes cannot be ironed.
  it('403 says only your own clothes can be ironed', () => {
    expect(logic.describeError(403, 'Item 5 belongs to another user', 'mark')).toMatch(/your own clothes/i);
  });

  it('404 says the item no longer exists and the list was refreshed', () => {
    expect(logic.describeError(404, 'Item 9 not found', 'mark')).toMatch(/no longer exists.*refreshed/i);
  });

  it('409 says the item is not waiting to be ironed any more and the list was refreshed', () => {
    expect(logic.describeError(409, 'Item 9 is not waiting to be ironed', 'mark')).toMatch(
      /not waiting to be ironed any more.*refreshed/i
    );
  });

  it('a server error mentions the status code', () => {
    expect(logic.describeError(500, '', 'load')).toMatch(/error 500/i);
  });

  it('no status at all means the server could not be reached', () => {
    expect(logic.describeError(0, '', 'load')).toMatch(/could not reach the server/i);
  });

  // 404 and 409 mean the list on screen is out of date, so the page reloads it.
  it('reloads the list after 404 and 409 only', () => {
    expect(logic.refreshAfter(404)).toBe(true);
    expect(logic.refreshAfter(409)).toBe(true);
    for (const status of [0, 400, 401, 403, 500]) expect(logic.refreshAfter(status)).toBe(false);
  });
});

// Draft: the queue is grouped by iron setting, lowest heat first (the iron heats up as you go).
describe('IroningLogic.groupByHeat', () => {
  const logic = loadLogic();
  const task = (id: number, name: string, temperature: number, notes: string[] = []) => ({
    item: { id, name, category: 'tops', color: 'white', fabric: 'cotton', status: 'ironing' },
    temperature,
    notes,
  });

  it('returns no groups for an empty queue', () => {
    expect(plain(logic.groupByHeat([]))).toEqual([]);
  });

  it('orders the groups low, medium, high and leaves out the empty ones', () => {
    const groups = logic.groupByHeat([task(1, 'Jeans', 200), task(2, 'Silk', 110), task(3, 'Shirt', 150)]);
    expect(groups.map((g: any) => g.level)).toEqual(['low', 'medium', 'high']);
    const onlyHigh = logic.groupByHeat([task(1, 'Jeans', 200)]);
    expect(onlyHigh.map((g: any) => g.level)).toEqual(['high']);
  });

  it('gives each group a label, a dot count, a temperature range and its tasks as views', () => {
    const [low] = logic.groupByHeat([task(1, 'Silk', 110), task(2, 'Scarf', 100)]);
    expect(low.label).toBe('Low heat');
    expect(low.dots).toBe(1);
    expect(low.range).toBe('100 to 110 °C');
    expect(low.tasks.map((t: any) => t.name)).toEqual(['Scarf', 'Silk']); // cooler first, then by name
  });

  it('shows one temperature when every item in a group has the same one', () => {
    const [medium] = logic.groupByHeat([task(1, 'Shirt', 150), task(2, 'Polo', 150)]);
    expect(medium.range).toBe('150 °C');
    expect(medium.dots).toBe(2);
  });

  it('uses the same heat levels as heatLevel and counts the items', () => {
    const [high] = logic.groupByHeat([task(1, 'Jeans', 200)]);
    expect(high.label).toBe(logic.heatLevel(200));
    expect(high.dots).toBe(3);
    expect(high.count).toBe(1);
    expect(high.countLabel).toBe('1 item');
  });

  it('does not change the tasks it is given', () => {
    const tasks = [task(1, 'Jeans', 200), task(2, 'Silk', 110)];
    const before = JSON.stringify(tasks);
    logic.groupByHeat(tasks);
    expect(JSON.stringify(tasks)).toBe(before);
  });

  it('keeps each item\'s photo link for the page', () => {
    const withPhoto = { ...task(1, 'Silk', 110), item: { ...task(1, 'Silk', 110).item, photoUrl: 'https://x.test/a.png' } };
    const [low] = logic.groupByHeat([withPhoto]);
    expect(low.tasks[0].photoUrl).toBe('https://x.test/a.png');
    expect(low.tasks[0].category).toBe('tops');
  });
});

describe('ironing page draft layout', () => {
  it('loads the photo helpers before the page script', () => {
    const html = read('ironing.html');
    const at = (s: string) => html.indexOf(s);
    expect(at('items-logic.js')).toBeGreaterThan(-1);
    expect(at('item-photo.js')).toBeGreaterThan(at('items-logic.js'));
    expect(at('item-photo.js')).toBeLessThan(at('ironing.js"'));
  });

  it('draws the heat dots and the grouped rows with their own styles', () => {
    const css = read('ironing.css');
    for (const selector of ['.heat-group', '.heat-dots', '.iron-row']) expect(css).toContain(selector);
  });

  it('puts every item name and photo into the page through the DOM, never as HTML', () => {
    const js = read('ironing.js');
    expect(js).toContain('ItemPhoto');
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });
});

// Draft: the empty queue is a real empty state: what happened, what to do next, and a heat guide.
describe('IroningLogic empty state', () => {
  const logic = loadLogic();

  it('splits the empty message into a title and a body without changing the message', () => {
    expect(logic.EMPTY_TITLE).toBe('Nothing to iron right now');
    expect(logic.EMPTY_BODY).toBe('Clothes that need ironing appear here after a wash.');
    expect(logic.EMPTY_MESSAGE).toBe(logic.EMPTY_TITLE + '. ' + logic.EMPTY_BODY);
  });

  it('has a heat guide with the three settings, using the same limits as heatLevel', () => {
    const guide = plain(logic.heatGuide());
    expect(guide.map((g: any) => g.label)).toEqual(['Low heat', 'Medium heat', 'High heat']);
    expect(guide.map((g: any) => g.dots)).toEqual([1, 2, 3]);
    expect(guide.map((g: any) => g.range)).toEqual(['Up to 110 °C', '111 to 150 °C', 'Above 150 °C']);
    expect(logic.heatLevel(110)).toBe('Low heat');
    expect(logic.heatLevel(111)).toBe('Medium heat');
    expect(logic.heatLevel(150)).toBe('Medium heat');
    expect(logic.heatLevel(151)).toBe('High heat');
  });
});

describe('ironing page empty state layout', () => {
  it('sends the person to the Laundry page and draws the panel with its own styles', () => {
    expect(read('ironing.js')).toContain("'laundry.html'");
    expect(read('ironing.css')).toContain('.empty-panel');
    expect(read('ironing.js')).toContain('heatGuide');
  });
});
