import { Item } from '../../../domain/entities/Item';
import { MatchContext, MatchingRule, WeakResult } from './MatchingRule';
import { itemFitsSeason } from './matchingTables';
import { share } from './share';

export class SeasonRule implements MatchingRule {
  readonly name = 'season';

  score(items: Item[], context: MatchContext): number {
    return share(items, (item) => this.fits(item, context));
  }

  weakItems(items: Item[], context: MatchContext): WeakResult {
    return { itemIds: items.filter((item) => !this.fits(item, context)).map((item) => item.id) };
  }

  private fits(item: Item, { season }: MatchContext): boolean {
    return itemFitsSeason(item.season, season);
  }
}
