import { Occasion } from '../../../src/domain/enums/Occasion';
import { Season } from '../../../src/domain/enums/Season';
import { ColorRule } from '../../../src/services/outfits/matching/ColorRule';
import { MatchContext, MatchingRule } from '../../../src/services/outfits/matching/MatchingRule';
import { OccasionRule } from '../../../src/services/outfits/matching/OccasionRule';
import { SeasonRule } from '../../../src/services/outfits/matching/SeasonRule';
import { makeItem } from '../../helpers/outfitFixtures';

const context: MatchContext = { occasion: Occasion.CASUAL, season: Season.WINTER };

// weakItems answers "which items pulled this rule's score down", with the same test score() uses.
describe('SeasonRule.weakItems', () => {
  const rule = new SeasonRule();

  it('names the items that do not fit the season, and only them', () => {
    const wool = makeItem({ id: 1, season: 'Winter' });
    const linen = makeItem({ id: 2, season: 'Summer' });
    const anyTime = makeItem({ id: 3, season: 'All Season' });

    expect(rule.weakItems([wool, linen, anyTime], context)).toEqual({ itemIds: [2] });
  });

  it('is empty when the score is 100', () => {
    const items = [makeItem({ season: 'winter' }), makeItem({ season: 'All Season' })];
    expect(rule.score(items, context)).toBe(100);
    expect(rule.weakItems(items, context).itemIds).toEqual([]);
  });

  it('is empty for an empty outfit', () => {
    expect(rule.weakItems([], context).itemIds).toEqual([]);
  });

  it('agrees with score: 3 of 4 fitting is 75 and one weak item', () => {
    const items = [
      makeItem({ id: 11, season: 'winter' }),
      makeItem({ id: 12, season: 'winter' }),
      makeItem({ id: 13, season: 'winter' }),
      makeItem({ id: 14, season: 'summer' }),
    ];
    expect(rule.score(items, context)).toBe(75);
    expect(rule.weakItems(items, context).itemIds).toEqual([14]);
  });
});

describe('OccasionRule.weakItems', () => {
  const rule = new OccasionRule();
  const formal: MatchContext = { occasion: Occasion.FORMAL, season: Season.WINTER };

  it('names the items whose category does not fit the occasion', () => {
    const shirt = makeItem({ id: 21, category: 'shirt' });
    const hoodie = makeItem({ id: 22, category: 'hoodie' });

    expect(rule.score([shirt, hoodie], formal)).toBe(50);
    expect(rule.weakItems([shirt, hoodie], formal)).toEqual({ itemIds: [22] });
  });

  it('is empty when the score is 100', () => {
    const items = [makeItem({ category: 'shirt' })];
    expect(rule.score(items, formal)).toBe(100);
    expect(rule.weakItems(items, formal).itemIds).toEqual([]);
  });

  it('is empty for an empty outfit', () => {
    expect(rule.weakItems([], context).itemIds).toEqual([]);
  });
});

describe('ColorRule.weakItems', () => {
  const rule: MatchingRule = new ColorRule();

  it('lists the clashing pair and both of its items', () => {
    const red = makeItem({ id: 31, color: 'red' });
    const green = makeItem({ id: 32, color: 'green' });

    expect(rule.weakItems([red, green], context)).toEqual({ itemIds: [31, 32], pairs: [[31, 32]] });
  });

  it('keeps an item that clashes with two others once in itemIds, and lists both pairs', () => {
    const red = makeItem({ id: 41, color: 'red' });
    const green = makeItem({ id: 42, color: 'green' });
    const alsoGreen = makeItem({ id: 43, color: 'green' });

    const weak = rule.weakItems([red, green, alsoGreen], context);

    expect(weak.pairs).toEqual([[41, 42], [41, 43]]);
    expect(weak.itemIds).toEqual([41, 42, 43]);
  });

  it('leaves out an item that matches everything', () => {
    const red = makeItem({ id: 51, color: 'red' });
    const green = makeItem({ id: 52, color: 'green' });
    const black = makeItem({ id: 53, color: 'black' });

    const weak = rule.weakItems([red, green, black], context);

    expect(rule.score([red, green, black], context)).toBe(67);
    expect(weak).toEqual({ itemIds: [51, 52], pairs: [[51, 52]] });
  });

  it('is empty when the score is 100', () => {
    const items = [makeItem({ color: 'black' }), makeItem({ color: 'red' })];
    expect(rule.score(items, context)).toBe(100);
    expect(rule.weakItems(items, context)).toEqual({ itemIds: [], pairs: [] });
  });

  it('is empty for one item and for an empty outfit', () => {
    expect(rule.weakItems([makeItem({ color: 'red' })], context).itemIds).toEqual([]);
    expect(rule.weakItems([], context).itemIds).toEqual([]);
  });
});
