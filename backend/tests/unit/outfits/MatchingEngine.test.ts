import { Item } from '../../../src/domain/entities/Item';
import { Occasion } from '../../../src/domain/enums/Occasion';
import { Season } from '../../../src/domain/enums/Season';
import { MatchingEngine } from '../../../src/services/outfits/matching/MatchingEngine';
import { MatchContext, MatchingRule, WeakResult } from '../../../src/services/outfits/matching/MatchingRule';
import { makeItem } from '../../helpers/outfitFixtures';

const context: MatchContext = { occasion: Occasion.CASUAL, season: Season.SUMMER };

// A stub keeps these tests about the engine: the scores are fixed by the test.
class StubRule implements MatchingRule {
  constructor(
    readonly name: string,
    private readonly scores: Map<Item[], number>
  ) {}

  score(items: Item[]): number {
    return this.scores.get(items) ?? 0;
  }

  weakItems(): WeakResult {
    return { itemIds: [] };
  }
}

describe('MatchingEngine', () => {
  const first = [makeItem({ id: 101 })];
  const second = [makeItem({ id: 102 })];
  const third = [makeItem({ id: 103 })];

  it('adds the score of every rule', () => {
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[first, 30]])),
      new StubRule('b', new Map([[first, 12]])),
    ]);

    const [ranked] = engine.rank([first], context);

    expect(ranked.totalScore).toBe(42);
    expect(ranked.breakdown).toEqual([
      { rule: 'a', score: 30, weakItemIds: [] },
      { rule: 'b', score: 12, weakItemIds: [] },
    ]);
  });

  it('ranks candidates from the highest total to the lowest', () => {
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[first, 10], [second, 90], [third, 50]])),
    ]);

    const ranked = engine.rank([first, second, third], context);

    expect(ranked.map((outfit) => outfit.totalScore)).toEqual([90, 50, 10]);
    expect(ranked[0].items).toBe(second);
  });

  it('lets one rule outvote another when the totals say so', () => {
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[first, 100], [second, 0]])),
      new StubRule('b', new Map([[first, 0], [second, 60]])),
      new StubRule('c', new Map([[first, 0], [second, 60]])),
    ]);

    expect(engine.rank([first, second], context)[0].items).toBe(second);
  });

  it('breaks equal totals by the strongest weakest rule', () => {
    const lopsided = [makeItem({ id: 211 })];
    const balanced = [makeItem({ id: 212 })];
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[lopsided, 100], [balanced, 75]])),
      new StubRule('b', new Map([[lopsided, 50], [balanced, 75]])),
    ]);

    const ranked = engine.rank([lopsided, balanced], context);

    expect(ranked.map((outfit) => outfit.totalScore)).toEqual([150, 150]);
    expect(ranked[0].items).toBe(balanced);
  });

  it('still ranks a higher total first even when its weakest rule is weaker', () => {
    const higher = [makeItem({ id: 221 })];
    const steadier = [makeItem({ id: 222 })];
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[higher, 100], [steadier, 75]])),
      new StubRule('b', new Map([[higher, 60], [steadier, 75]])),
    ]);

    expect(engine.rank([steadier, higher], context)[0].items).toBe(higher);
  });

  it('checks the weakest rule before the number of items', () => {
    const small = [makeItem({ id: 231 })];
    const large = [makeItem({ id: 232 }), makeItem({ id: 233 })];
    const engine = new MatchingEngine([
      new StubRule('a', new Map([[small, 60], [large, 90]])),
      new StubRule('b', new Map([[small, 60], [large, 30]])),
    ]);

    expect(engine.rank([large, small], context)[0].items).toBe(small);
  });

  it('prefers the more complete outfit when totals tie', () => {
    const small = [makeItem({ id: 201 })];
    const large = [makeItem({ id: 202 }), makeItem({ id: 203 })];
    const engine = new MatchingEngine([new StubRule('a', new Map([[small, 5], [large, 5]]))]);

    expect(engine.rank([small, large], context)[0].items).toBe(large);
  });

  it('breaks remaining ties by item id so the order never changes', () => {
    const later = [makeItem({ id: 302 })];
    const earlier = [makeItem({ id: 301 })];
    const engine = new MatchingEngine([]);

    expect(engine.rank([later, earlier], context)[0].items).toBe(earlier);
  });

  it('hands the occasion and season to each rule', () => {
    const score = jest.fn().mockReturnValue(1);
    const engine = new MatchingEngine([{ name: 'spy', score, weakItems: () => ({ itemIds: [] }) }]);

    engine.rank([first], context);

    expect(score).toHaveBeenCalledWith(first, context);
  });

  // NFR2: a new rule is added by passing another class to the constructor.
  // Nothing in MatchingEngine changes, and this class exists only in the test.
  it('runs a new rule without any change to the engine (NFR2)', () => {
    class PrefersLinenRule implements MatchingRule {
      readonly name = 'linen';

      score(items: Item[]): number {
        return items.filter((item) => item.fabric === 'linen').length * 10;
      }

      weakItems(): WeakResult {
        return { itemIds: [] };
      }
    }

    const linen = [makeItem({ id: 401, fabric: 'linen' })];
    const wool = [makeItem({ id: 402, fabric: 'wool' })];
    const engine = new MatchingEngine([new PrefersLinenRule()]);

    const ranked = engine.rank([wool, linen], context);

    expect(ranked[0].items).toBe(linen);
    expect(ranked[0].breakdown).toEqual([{ rule: 'linen', score: 10, weakItemIds: [] }]);
  });

  // The engine only forwards what a rule says about its weak items; it never looks at a rule's name.
  it('copies each rule\'s weak items into its breakdown entry, and weakPairs only when given', () => {
    const pair = [makeItem({ id: 501 }), makeItem({ id: 502 })];
    const withPairs: MatchingRule = {
      name: 'anything',
      score: () => 50,
      weakItems: () => ({ itemIds: [501, 502], pairs: [[501, 502]] }),
    };
    const withoutPairs: MatchingRule = {
      name: 'other',
      score: () => 100,
      weakItems: () => ({ itemIds: [] }),
    };

    const [ranked] = new MatchingEngine([withPairs, withoutPairs]).rank([pair], context);

    expect(ranked.breakdown).toEqual([
      { rule: 'anything', score: 50, weakItemIds: [501, 502], weakPairs: [[501, 502]] },
      { rule: 'other', score: 100, weakItemIds: [] },
    ]);
    expect('weakPairs' in ranked.breakdown[1]).toBe(false);
  });

  it('does not let weak items change the total or the order', () => {
    const a = [makeItem({ id: 511 })];
    const b = [makeItem({ id: 512 })];
    const rule: MatchingRule = {
      name: 'x',
      score: (items) => (items === a ? 10 : 20),
      weakItems: () => ({ itemIds: [511, 512] }),
    };

    const ranked = new MatchingEngine([rule]).rank([a, b], context);

    expect(ranked.map((outfit) => outfit.totalScore)).toEqual([20, 10]);
  });
});
