import fs from 'fs';
import path from 'path';
import vm from 'vm';

// The three tabs of the Recurring tasks page (frontend/recurring.html, recurring-logic.js,
// recurring.js). The pill bar uses the same .tabs styles as the Outfits page.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8').split('\r').join('');
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function loadLogic() {
  const sandbox: Record<string, any> = {};
  sandbox.window = sandbox;
  vm.runInNewContext(read('recurring-logic.js'), sandbox);
  return sandbox.RecurringLogic;
}

describe('RecurringLogic tabs', () => {
  const logic = loadLogic();

  it('has the three tabs in order, "This week" first and by default', () => {
    expect(plain(logic.TABS)).toEqual(['week', 'reminders', 'tasks']);
    expect(logic.DEFAULT_TAB).toBe('week');
  });

  it.each([
    ['week', 'ArrowRight', 'reminders'],
    ['tasks', 'ArrowRight', 'week'],
    ['week', 'ArrowLeft', 'tasks'],
    ['reminders', 'ArrowLeft', 'week'],
    ['tasks', 'Home', 'week'],
    ['week', 'End', 'tasks'],
  ])('from %s the %s key goes to %s', (from, key, to) => {
    expect(logic.tabAfterKey(from, key)).toBe(to);
  });

  it('leaves other keys alone', () => {
    for (const key of ['Tab', 'Enter', 'a', 'ArrowDown']) expect(logic.tabAfterKey('week', key)).toBeNull();
  });
});

describe('RecurringLogic unread badge', () => {
  const logic = loadLogic();

  it('counts the reminders that are not read', () => {
    expect(logic.unreadCount([{ read: false }, { read: true }, { read: false }])).toBe(2);
    expect(logic.unreadCount([])).toBe(0);
  });

  it('shows the number on the tab, and hides it at 0', () => {
    expect(plain(logic.unreadBadge(2))).toEqual({ hidden: false, text: '2', label: '2 unread' });
    expect(plain(logic.unreadBadge(0))).toEqual({ hidden: true, text: '', label: '' });
  });
});

describe('recurring.html tabs', () => {
  const html = read('recurring.html');

  it('has a labelled tablist of three tabs under the add form, with "This week" selected', () => {
    expect(html.indexOf('id="taskForm"')).toBeLessThan(html.indexOf('role="tablist"'));
    expect(html).toMatch(/<div class="tabs" role="tablist" aria-label="[^"]+">/);
    const tabs = [...html.matchAll(/<button type="button" role="tab" id="tab-(\w+)" data-tab="(\w+)" aria-controls="panel-(\w+)" aria-selected="(\w+)"/g)];
    expect(tabs.map((m) => [m[1], m[2], m[3], m[4]])).toEqual([
      ['week', 'week', 'week', 'true'],
      ['reminders', 'reminders', 'reminders', 'false'],
      ['tasks', 'tasks', 'tasks', 'false'],
    ]);
    expect(html).toMatch(/This week<\/button>[\s\S]*Reminders <span id="unreadCount"[^>]*hidden[\s\S]*My weekly tasks<\/button>/);
  });

  it('has one tabpanel per tab, only the first one visible', () => {
    for (const [key, hidden] of [['week', false], ['reminders', true], ['tasks', true]] as const) {
      const tag = new RegExp(`<section class="card static" id="panel-${key}" role="tabpanel" aria-labelledby="tab-${key}"[^>]*>`).exec(html);
      expect(tag).not.toBeNull();
      expect(/\shidden[\s>]/.test(tag![0])).toBe(hidden);
    }
  });

  it('shares the pill styles with the Outfits page instead of copying them', () => {
    expect(read('theme.css')).toMatch(/\.tabs \{[^}]*display: inline-flex;/);
    expect(read('theme.css')).toMatch(/\.tabs button\[aria-current="true"\], \.tabs button\[aria-selected="true"\] \{/);
    expect(read('outfits.html')).not.toMatch(/\.tabs button/);
    expect(read('outfits.html')).toContain('class="tabs"');
  });

  // .count-badge sets display, which would otherwise show an empty pill for a hidden badge.
  it('really hides the badge at 0', () => {
    expect(read('theme.css')).toMatch(/\.count-badge\[hidden\] \{ display: none; \}/);
  });

  it('loads the page logic before the page script', () => {
    expect(html.indexOf('recurring-logic.js')).toBeGreaterThan(-1);
    expect(html.indexOf('recurring-logic.js')).toBeLessThan(html.indexOf('recurring.js"'));
  });
});

describe('recurring.js tabs', () => {
  const js = read('recurring.js');

  it('shows only the selected panel, with one tab in the tab order, and keeps the choice in memory only', () => {
    expect(js).toContain("tab.setAttribute('aria-selected', String(selected));");
    expect(js).toContain('tab.tabIndex = selected ? 0 : -1;');
    expect(js).toContain('panel.hidden = !selected;');
    expect(js).toContain('L.tabAfterKey(');
    expect(js).toContain('L.unreadBadge(');
    expect(js).not.toMatch(/localStorage|sessionStorage|innerHTML/);
  });

  it('keeps the actions of each list', () => {
    for (const text of ["'Complete'", "'Mark read'", "'Delete'", 'No weekly tasks yet', 'Nothing due this week', 'No reminders yet']) {
      expect(js).toContain(text);
    }
  });
});
