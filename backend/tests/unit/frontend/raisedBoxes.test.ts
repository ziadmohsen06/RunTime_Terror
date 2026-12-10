import fs from 'fs';
import path from 'path';

// Small boxes that sit inside a card take the --surface-raised shade, so they stand out from the card.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

describe('raised shade for boxes inside cards', () => {
  const theme = read('theme.css');
  const light = theme.slice(theme.indexOf(':root'), theme.indexOf('[data-theme="dark"]'));
  const dark = theme.slice(theme.indexOf('[data-theme="dark"]'), theme.indexOf('/* ---------- Base reset'));

  it('defines --surface-raised in light and dark, different from --surface', () => {
    for (const block of [light, dark]) {
      const raised = block.match(/--surface-raised:\s*(#[0-9a-f]{6})/i);
      const surface = block.match(/--surface:\s*(#[0-9a-f]{6})/i);
      expect(raised).not.toBeNull();
      expect(raised![1].toLowerCase()).not.toBe(surface![1].toLowerCase());
    }
  });

  it('shades a card inside a card, the laundry rows, the wear stats and the outfit picker', () => {
    expect(theme).toMatch(/\.card \.card\s*\{\s*background:\s*var\(--surface-raised\)/);
    expect(read('laundry.css')).toMatch(/#cleanItems \.list-row\s*\{[^}]*background:\s*var\(--surface-raised\)/);
    expect(read('wear-log.css')).toMatch(/\.wear-stat\s*\{[^}]*background:\s*var\(--surface-raised\)/);
    expect(read('outfits.html')).toMatch(/\.item-choice\s*\{[^}]*background:\s*var\(--surface-raised\)/);
  });

  it('has a hover shade in both themes, used by every raised box', () => {
    for (const block of [light, dark]) expect(block).toMatch(/--surface-raised-hover:\s*#[0-9a-f]{6}/i);
    expect(theme).toMatch(/\.card \.card:not\(\.is-selected\):hover\s*\{[^}]*--surface-raised-hover/);
    expect(read('laundry.css')).toMatch(/#cleanItems \.list-row:hover\s*\{[^}]*--surface-raised-hover/);
    expect(read('wear-log.css')).toMatch(/\.wear-stat:hover\s*\{[^}]*--surface-raised-hover/);
    expect(read('outfits.html')).toMatch(/\.item-choice:hover\s*\{[^}]*--surface-raised-hover/);
  });
});
