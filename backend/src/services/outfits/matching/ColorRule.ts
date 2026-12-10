import { Item } from '../../../domain/entities/Item';
import { MatchingRule, WeakResult } from './MatchingRule';
import { colorsMatch } from './matchingTables';
import { share } from './share';

function pairsOf(items: Item[]): [Item, Item][] {
  return items.flatMap((item, index) =>
    items.slice(index + 1).map((other): [Item, Item] => [item, other])
  );
}

const matches = ([first, second]: [Item, Item]): boolean => colorsMatch(first.color, second.color);

export class ColorRule implements MatchingRule {
  readonly name = 'color';

  score(items: Item[]): number {
    const pairs = pairsOf(items);
    if (pairs.length === 0) {
      return 100;
    }
    return share(pairs, matches);
  }

  weakItems(items: Item[]): WeakResult {
    const pairs = pairsOf(items)
      .filter((pair) => !matches(pair))
      .map(([first, second]): [number, number] => [first.id, second.id]);
    const itemIds = items.map((item) => item.id).filter((id) => pairs.some((pair) => pair.includes(id)));
    return { itemIds, pairs };
  }
}
