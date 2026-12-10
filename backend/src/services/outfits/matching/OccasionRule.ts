import { Item } from '../../../domain/entities/Item';
import { MatchContext, MatchingRule, WeakResult } from './MatchingRule';
import { categoryFitsOccasion } from './matchingTables';
import { share } from './share';

export class OccasionRule implements MatchingRule {
  readonly name = 'occasion';

  score(items: Item[], context: MatchContext): number {
    return share(items, (item) => this.fits(item, context));
  }

  weakItems(items: Item[], context: MatchContext): WeakResult {
    return { itemIds: items.filter((item) => !this.fits(item, context)).map((item) => item.id) };
  }

  private fits(item: Item, { occasion }: MatchContext): boolean {
    return categoryFitsOccasion(item.category, occasion);
  }
}
