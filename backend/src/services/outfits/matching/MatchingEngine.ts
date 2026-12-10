import { Item } from '../../../domain/entities/Item';
import { MatchContext, MatchingRule } from './MatchingRule';

export interface RuleScore {
  rule: string;
  score: number;
  // The items that pulled this rule's score down (and, for pair rules, the failing pairs),
  // forwarded from the rule as it returned them.
  weakItemIds: number[];
  weakPairs?: [number, number][];
}

export interface RankedOutfit {
  items: Item[];
  totalScore: number;
  breakdown: RuleScore[];
}

function sortedIds(items: Item[]): number[] {
  return items.map((item) => item.id).sort((a, b) => a - b);
}

// The lowest single rule score. With no rules there is nothing to be weak at, so it is 0.
function weakestScore(outfit: RankedOutfit): number {
  return outfit.breakdown.length === 0 ? 0 : Math.min(...outfit.breakdown.map(({ score }) => score));
}

function compareIds(a: Item[], b: Item[]): number {
  const idsOfB = sortedIds(b);
  const firstDifference = sortedIds(a).map((id, index) => id - idsOfB[index]).find(Boolean);
  return firstDifference ?? 0;
}

// Runs whichever rules it is given, adds their scores, and ranks. It knows no rule
// by name, which is what lets a new rule join without editing this class (NFR2).
export class MatchingEngine {
  constructor(private readonly rules: readonly MatchingRule[]) {}

  rank(candidates: Item[][], context: MatchContext): RankedOutfit[] {
    return candidates
      .map((items) => this.evaluate(items, context))
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          // Equal totals: the outfit whose weakest rule is stronger wins, so a weak color
          // or season can't hide behind a perfect occasion score.
          weakestScore(b) - weakestScore(a) ||
          b.items.length - a.items.length ||
          compareIds(a.items, b.items)
      );
  }

  private evaluate(items: Item[], context: MatchContext): RankedOutfit {
    const breakdown = this.rules.map((rule): RuleScore => {
      const { itemIds, pairs } = rule.weakItems(items, context);
      return {
        rule: rule.name,
        score: rule.score(items, context),
        weakItemIds: itemIds,
        ...(pairs ? { weakPairs: pairs } : {}),
      };
    });
    const totalScore = breakdown.reduce((total, { score }) => total + score, 0);
    return { items, totalScore, breakdown };
  }
}
