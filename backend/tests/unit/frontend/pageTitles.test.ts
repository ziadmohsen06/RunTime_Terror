import fs from 'fs';
import path from 'path';

// Every app page has its title and no intro sentence under it. The content starts the same
// distance under the title on all of them (the rule is in theme.css, not repeated per page).
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

const PAGES = [
  { file: 'items.html', title: 'My Closet', removed: 'Manage your clothes and keep track of their status.' },
  { file: 'outfits.html', title: 'Outfits', removed: 'Ranked suggestions, your own builder and saved looks on one page. Clean items only.' },
  {
    file: 'laundry.html',
    title: 'Laundry',
    removed: 'Mark clothes dirty, wash them in loads of the same color and fabric group, and follow each load until it is done.',
  },
  {
    file: 'ironing.html',
    title: 'Ironing',
    removed:
      'Washed clothes that need ironing wait here, with the iron temperature and care notes for their fabric. Mark an item as ironed and it goes back to your closet as clean.',
  },
  { file: 'wear-log.html', title: 'Wear log', removed: 'Log what you wore and see which clothes you wear the most and the least.' },
  {
    file: 'recurring.html',
    title: 'Recurring tasks',
    removed: 'Weekly chores like laundry day or a closet check. Each week gets its own to-do and reminder.',
  },
];

describe.each(PAGES)('$file', ({ file, title, removed }) => {
  const html = read(file);

  it(`still has the title "${title}" as its only h1`, () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(`<h1>${title}</h1>`);
  });

  it('has no intro sentence under the title', () => {
    expect(html).not.toContain(removed);
    // The next thing after the title is never a paragraph (or an empty one).
    expect(html).not.toMatch(/<\/h1>\s*(<\/div>\s*)?<p[ >]/);
    expect(html).not.toMatch(/<p[^>]*>\s*<\/p>/);
  });

  it('keeps the main area, and the noscript nav on the pages that have one', () => {
    expect(html).toContain('<main class="main">');
    // The Closet and Outfits pages never had a noscript nav; the other four keep theirs.
    if (!['items.html', 'outfits.html'].includes(file)) expect(html).toContain('<noscript>');
  });
});

describe('the gap under the title', () => {
  const theme = read('theme.css');

  it('is one rule in theme.css, for the plain title and for the outfits header', () => {
    expect(theme).toMatch(/\.main > h1:first-of-type \{ margin-bottom: 20px; \}/);
    expect(theme).toMatch(/\.page-head \{[^}]*margin-bottom: 20px;/);
    expect(theme).toMatch(/\.page-head h1 \{ margin-bottom: 0; \}/);
  });

  it('is not changed again by a page stylesheet', () => {
    expect(read('items.css')).not.toMatch(/h1:first-of-type/);
    expect(read('ironing.css')).toMatch(/\.queue-bar \{[^}]*margin: 0 0 14px;/);
  });

  it('leaves the login page with its own welcome line', () => {
    expect(read('login.html')).toContain('Log in to see your closet.');
  });
});
