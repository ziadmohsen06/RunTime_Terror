import fs from 'fs';
import path from 'path';
import vm from 'vm';

// The Recurring tasks page (frontend/recurring.html, recurring-logic.js, recurring.js, recurring.css):
// one vertical page with an add bar, a Monday-to-Sunday timeline and two collapsible sections.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8').split('\r').join('');
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('recurring-logic.js'), sandbox);
  return sandbox.RecurringLogic;
}

const occurrence = (dueDate: string, title: string, dayOfWeek: string, status = 'PENDING') => ({
  id: Math.abs(hash(title + dueDate)),
  title,
  dayOfWeek,
  dueDate,
  periodKey: '2026-W50',
  status,
});
function hash(text: string) {
  return [...text].reduce((total, char) => (total * 31 + char.charCodeAt(0)) | 0, 7);
}

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

describe('RecurringLogic.weekDays', () => {
  const logic = loadLogic();

  it('always returns seven days, Monday to Sunday', () => {
    const days = logic.weekDays([], '2026-12-10');
    expect(days.map((day: any) => day.dayOfWeek)).toEqual(DAYS);
  });

  it('has no dates and no items for an empty list, and nobody is today', () => {
    const days = logic.weekDays([], '2026-12-10');
    expect(days.every((day: any) => day.dateIso === null && day.items.length === 0 && day.isToday === false)).toBe(true);
  });

  it('takes the dates of the whole week from the one task there is', () => {
    const days = logic.weekDays([occurrence('2026-12-09', 'Laundry', 'WEDNESDAY')], '2026-12-01');
    expect(days.map((day: any) => day.dateIso)).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
    expect(days.map((day: any) => day.items.length)).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(days[2].items[0].title).toBe('Laundry');
  });

  it('keeps two tasks on one day, sorted by title', () => {
    const days = logic.weekDays(
      [occurrence('2026-12-12', 'Wash coats', 'SATURDAY'), occurrence('2026-12-12', 'Closet check', 'SATURDAY')],
      '2026-12-01'
    );
    expect(days[5].items.map((item: any) => item.title)).toEqual(['Closet check', 'Wash coats']);
  });

  it('sorts a day by due date first, then by title', () => {
    const days = logic.weekDays(
      [occurrence('2026-12-08', 'B', 'TUESDAY'), occurrence('2026-12-07', 'Z', 'MONDAY'), occurrence('2026-12-08', 'A', 'TUESDAY')],
      '2026-12-01'
    );
    expect(days[0].items.map((item: any) => item.title)).toEqual(['Z']);
    expect(days[1].items.map((item: any) => item.title)).toEqual(['A', 'B']);
  });

  it('marks only the day that matches the injected today, in the middle of the week', () => {
    const days = logic.weekDays([occurrence('2026-12-12', 'Laundry', 'SATURDAY')], '2026-12-10');
    expect(days.map((day: any) => day.isToday)).toEqual([false, false, false, true, false, false, false]);
  });

  it('marks Sunday when today is the last day of the week', () => {
    const days = logic.weekDays([occurrence('2026-12-12', 'Laundry', 'SATURDAY')], '2026-12-13');
    expect(days.map((day: any) => day.isToday)).toEqual([false, false, false, false, false, false, true]);
  });

  it('marks nothing when today is outside the week the tasks belong to', () => {
    const days = logic.weekDays([occurrence('2026-12-12', 'Laundry', 'SATURDAY')], '2026-12-20');
    expect(days.some((day: any) => day.isToday)).toBe(false);
  });

  it('counts across a month and year change', () => {
    const days = logic.weekDays([occurrence('2027-01-01', 'Reset', 'FRIDAY')], '2026-12-30');
    expect(days.map((day: any) => day.dateIso)).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
    expect(days[2].isToday).toBe(true);
    expect(days[4].items).toHaveLength(1);
  });

  it('does not change the list it was given', () => {
    const list = [occurrence('2026-12-08', 'B', 'TUESDAY'), occurrence('2026-12-07', 'A', 'MONDAY')];
    logic.weekDays(list, '2026-12-10');
    expect(list.map((item) => item.title)).toEqual(['B', 'A']);
  });
});

describe('RecurringLogic.dayLabels', () => {
  const logic = loadLogic();

  it('gives the short name, the date and the spoken heading', () => {
    expect(plain(logic.dayLabels({ dayOfWeek: 'MONDAY', dateIso: '2026-12-07', isToday: false }))).toEqual({
      short: 'Mon', dateText: 'Dec 7', spoken: 'Monday, Dec 7',
    });
  });

  it('says Today for today, and still speaks the real date', () => {
    expect(plain(logic.dayLabels({ dayOfWeek: 'THURSDAY', dateIso: '2026-12-10', isToday: true }))).toEqual({
      short: 'Thu', dateText: 'Today', spoken: 'Thursday, Dec 10 (today)',
    });
  });

  it('copes with a day that has no known date', () => {
    expect(plain(logic.dayLabels({ dayOfWeek: 'SUNDAY', dateIso: null, isToday: false }))).toEqual({
      short: 'Sun', dateText: '', spoken: 'Sunday',
    });
  });
});

describe('RecurringLogic.localIso', () => {
  it('writes a date as year-month-day using the local calendar day', () => {
    expect(loadLogic().localIso(new Date(2026, 11, 7, 23, 30))).toBe('2026-12-07');
    expect(loadLogic().localIso(new Date(2027, 0, 3, 0, 5))).toBe('2027-01-03');
  });
});

describe('RecurringLogic reminders', () => {
  const logic = loadLogic();

  it('counts the reminders that are not read', () => {
    expect(logic.unreadCount([{ read: false }, { read: true }, { read: false }])).toBe(2);
    expect(logic.unreadCount([])).toBe(0);
  });

  it('shows the number on the header, and hides it at 0', () => {
    expect(plain(logic.unreadBadge(2))).toEqual({ hidden: false, text: '2', label: '2 unread' });
    expect(plain(logic.unreadBadge(0))).toEqual({ hidden: true, text: '', label: '' });
  });

  it('opens the Reminders section only when something is unread', () => {
    expect(logic.shouldOpenReminders([{ read: true }, { read: false }])).toBe(true);
    expect(logic.shouldOpenReminders([{ read: true }])).toBe(false);
    expect(logic.shouldOpenReminders([])).toBe(false);
  });

  it('no longer has the tab helpers', () => {
    for (const name of ['TABS', 'DEFAULT_TAB', 'tabAfterKey']) expect(logic[name]).toBeUndefined();
  });
});

describe('recurring.html', () => {
  const html = read('recurring.html');
  const at = (text: string) => html.indexOf(text);

  it('keeps the title as the only h1, with no sentence under it, and the noscript nav', () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1>Recurring tasks<\/h1>\s*<section/);
    expect(html).toContain('<noscript>');
    for (const href of ['items', 'outfits', 'laundry', 'ironing', 'wear-log', 'recurring']) {
      expect(html).toContain(`href="${href}.html"`);
    }
  });

  it('links the page stylesheet after the theme', () => {
    expect(at('href="recurring.css"')).toBeGreaterThan(at('href="theme.css"'));
    expect(at('href="recurring.css"')).toBeLessThan(at('</head>'));
  });

  it('has the add form as one bar: label, title, day, button, then the message', () => {
    for (const id of ['taskForm', 'title', 'dayOfWeek', 'addButton', 'formMessage']) expect(html).toContain(`id="${id}"`);
    expect(at('Add a weekly task')).toBeLessThan(at('id="title"'));
    expect(at('id="title"')).toBeLessThan(at('id="dayOfWeek"'));
    expect(at('id="dayOfWeek"')).toBeLessThan(at('id="addButton"'));
    expect(at('id="addButton"')).toBeLessThan(at('id="formMessage"'));
    expect(html).toMatch(/<label for="title"[^>]*>Task title<\/label>/);
    expect(html).toMatch(/<label for="dayOfWeek"[^>]*>Day of the week<\/label>/);
    expect(html).toMatch(/id="formMessage" role="alert"/);
  });

  it('has the This week heading with its period label, then the timeline container', () => {
    expect(html).toMatch(/<h2[^>]*>This week <span id="periodLabel" class="muted num"><\/span><\/h2>/);
    expect(at('id="periodLabel"')).toBeLessThan(at('id="occurrences"'));
    expect(at('id="addButton"')).toBeLessThan(at('id="periodLabel"'));
  });

  it('has no tabs any more', () => {
    expect(html).not.toMatch(/role="tab"|role="tablist"|role="tabpanel"|tab-week|tab-reminders|tab-tasks|panel-week/);
  });

  it.each([
    ['remindersToggle', 'remindersPanel', 'Reminders'],
    ['tasksToggle', 'tasksPanel', 'My weekly tasks'],
  ])('has a real button %s that controls %s, collapsed to start with', (toggle, panel, label) => {
    const button = new RegExp(`<button type="button" id="${toggle}"[^>]*>`).exec(html);
    expect(button).not.toBeNull();
    expect(button![0]).toContain('aria-expanded="false"');
    expect(button![0]).toContain(`aria-controls="${panel}"`);
    expect(html).toMatch(new RegExp(`id="${toggle}"[^>]*>[\\s\\S]*?${label}`));
    expect(html).toMatch(new RegExp(`<div id="${panel}"[^>]*hidden`));
  });

  it('puts the unread badge inside the Reminders header so it shows when collapsed', () => {
    const header = html.slice(at('id="remindersToggle"'), at('id="remindersPanel"'));
    expect(header).toMatch(/<span id="unreadCount" class="count-badge num" hidden><\/span>/);
  });

  it('keeps the list containers the script fills', () => {
    for (const id of ['occurrences', 'reminders', 'tasks']) expect(html).toContain(`id="${id}"`);
    expect(at('id="remindersPanel"')).toBeLessThan(at('id="reminders"'));
    expect(at('id="tasksPanel"')).toBeLessThan(at('id="tasks"'));
  });

  it('lists the timeline first, then Reminders, then My weekly tasks', () => {
    expect(at('id="occurrences"')).toBeLessThan(at('id="remindersToggle"'));
    expect(at('id="remindersToggle"')).toBeLessThan(at('id="tasksToggle"'));
  });

  it('really hides the badge at 0, and shares the status chips from the theme', () => {
    expect(read('theme.css')).toMatch(/\.count-badge\[hidden\] \{ display: none; \}/);
    expect(read('theme.css')).toMatch(/\.status-chip \{/);
  });

  it('loads the page logic before the page script', () => {
    expect(at('recurring-logic.js')).toBeGreaterThan(-1);
    expect(at('recurring-logic.js')).toBeLessThan(at('recurring.js"'));
  });
});

describe('recurring.js', () => {
  const js = read('recurring.js');

  it('draws the week from the logic, as a real ordered list with a spoken heading per day', () => {
    expect(js).toContain('L.weekDays(');
    expect(js).toContain('L.dayLabels(');
    expect(js).toContain("document.createElement('ol')");
    expect(js).toContain("document.createElement('h3')");
    expect(js).toContain('sr-only');
    expect(js).toContain('Nothing due');
    expect(js).toMatch(/aria-hidden/);
  });

  it('chooses today from the browser clock only to pass it in', () => {
    expect(js).toContain('L.localIso(new Date())');
  });

  it('toggles the two sections with aria-expanded, and opens Reminders only when something is unread', () => {
    expect(js).toContain("setAttribute('aria-expanded'");
    expect(js).toContain('panel.hidden = !open;');
    expect(js).toContain('L.shouldOpenReminders(');
    expect(js).toContain('L.unreadBadge(');
  });

  it('keeps the choice in memory only and builds no HTML from strings', () => {
    expect(js).not.toMatch(/localStorage|sessionStorage|innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it('has none of the tab code left', () => {
    expect(js).not.toMatch(/tabAfterKey|selectTab|role="tab"|\[role="tab"\]|DEFAULT_TAB/);
  });

  it('keeps the actions, messages and error handling of each list', () => {
    for (const text of [
      "'Complete'", "'Mark read'", "'Delete'", 'No weekly tasks yet', 'Nothing due this week', 'No reminders yet',
      'function describeError', 'loadFailure(', 'Retry', 'Shell.toast(',
    ]) {
      expect(js).toContain(text);
    }
  });
});

describe('recurring.css', () => {
  const css = read('recurring.css');
  const withoutMotion = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/g, '');

  it('uses theme tokens only, with no hex colours', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(css).toMatch(/var\(--accent\)/);
    expect(css).toMatch(/var\(--border\)/);
  });

  it('draws the line and dots, with a filled dot for today and an accent outline for a day with tasks', () => {
    expect(css).toMatch(/\.day-rail::before/);
    expect(css).toMatch(/\.day\.has-tasks \.day-dot \{[^}]*border-color: var\(--accent\)/);
    expect(css).toMatch(/\.day\.is-today \.day-dot \{[^}]*background: var\(--accent\)/);
  });

  it('puts the day above its tasks on a phone', () => {
    expect(css).toMatch(/@media \(max-width: 640px\) \{[\s\S]*\.day \{[^}]*grid-template-columns/);
    expect(css).toMatch(/\.add-fields/);
  });

  it('has a visually hidden class and a visible keyboard focus', () => {
    expect(css).toMatch(/\.sr-only \{[^}]*position: absolute/);
    expect(css).toMatch(/\.fold-toggle:focus-visible \{[^}]*outline: 2px solid var\(--accent\)/);
  });

  it('animates only a short fade on expand, and never when reduced motion is on', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*\.fold-body:not\(\[hidden\]\)[^}]*animation/);
    expect(withoutMotion).not.toMatch(/animation|transition|@keyframes/);
  });

  it('does not set display on the collapsible bodies, so hidden still hides them', () => {
    expect(css).not.toMatch(/\.fold-body \{[^}]*display:/);
  });
});
