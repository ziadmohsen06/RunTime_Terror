import { Item } from '../../../src/domain/entities/Item';
import { ColorGroup } from '../../../src/domain/enums/ColorGroup';
import { FabricGroup } from '../../../src/domain/enums/FabricGroup';
import { ItemStatus } from '../../../src/domain/enums/ItemStatus';
import { colorGroupOf } from '../../../src/services/laundry/groups/colorGroupOf';
import { fabricGroupOf } from '../../../src/services/laundry/groups/fabricGroupOf';
import { groupDirtyItems } from '../../../src/services/laundry/groupDirtyItems';

// Derived story US-L12: As a user, I want my dirty clothes grouped into valid loads for me,
// so that I do not have to sort them by color and fabric by hand.
let nextId = 1;
const item = (color: string, fabric: string, id = nextId++): Item => ({
  id,
  userId: 1,
  name: `${color} ${fabric}`,
  category: 'top',
  color,
  season: 'summer',
  fabric,
  status: ItemStatus.DIRTY,
  createdAt: new Date(0),
});

describe('groupDirtyItems', () => {
  beforeEach(() => {
    nextId = 1;
  });

  it('returns nothing for no items', () => {
    expect(groupDirtyItems([])).toEqual([]);
  });

  it('returns one group for a single item', () => {
    const groups = groupDirtyItems([item('white', 'cotton')]);
    expect(groups).toHaveLength(1);
    expect(groups[0].colorGroup).toBe(ColorGroup.LIGHT);
    expect(groups[0].fabricGroup).toBe(FabricGroup.REGULAR);
    expect(groups[0].items.map((i) => i.id)).toEqual([1]);
  });

  it('puts items with the same color group and fabric group together', () => {
    const groups = groupDirtyItems([item('white', 'cotton'), item('beige', 'linen'), item('cream', 'cotton')]);
    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(3);
  });

  it('never mixes color groups or fabric groups', () => {
    const groups = groupDirtyItems([
      item('white', 'cotton'),
      item('navy', 'cotton'),
      item('blue', 'cotton'),
      item('white', 'silk'),
      item('white', 'denim'),
    ]);
    expect(groups).toHaveLength(5);
    for (const g of groups) {
      expect(g.items.every((i) => colorGroupOf(i.color) === g.colorGroup && fabricGroupOf(i.fabric) === g.fabricGroup)).toBe(true);
    }
  });

  it('puts every input item in exactly one group', () => {
    const input = [item('white', 'cotton'), item('navy', 'denim'), item('green', 'wool'), item('beige', 'linen')];
    const ids = groupDirtyItems(input).flatMap((g) => g.items.map((i) => i.id));
    expect(ids.sort()).toEqual(input.map((i) => i.id).sort());
  });

  it('orders the largest group first, then by color group name, then by fabric group name', () => {
    const groups = groupDirtyItems([
      item('white', 'silk'), // light / delicate (1)
      item('navy', 'cotton'), // dark / regular (1)
      item('blue', 'cotton'), // colored / regular (2)
      item('green', 'cotton'),
      item('white', 'denim'), // light / heavy (1)
    ]);
    expect(groups.map((g) => [g.colorGroup, g.fabricGroup])).toEqual([
      ['colored', 'regular'],
      ['dark', 'regular'],
      ['light', 'delicate'],
      ['light', 'heavy'],
    ]);
  });

  it('sorts the items of a group by id', () => {
    const groups = groupDirtyItems([item('white', 'cotton', 9), item('white', 'cotton', 2), item('white', 'cotton', 5)]);
    expect(groups[0].items.map((i) => i.id)).toEqual([2, 5, 9]);
  });

  it('gives the same result whatever the input order', () => {
    const input = [item('white', 'cotton'), item('navy', 'denim'), item('blue', 'cotton'), item('beige', 'cotton')];
    expect(groupDirtyItems([...input].reverse())).toEqual(groupDirtyItems(input));
  });

  it('does not change its input', () => {
    const input = [item('white', 'cotton', 3), item('navy', 'denim', 1), item('beige', 'cotton', 2)];
    const snapshot = JSON.parse(JSON.stringify(input));
    groupDirtyItems(input);
    expect(input.map((i) => i.id)).toEqual([3, 1, 2]);
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot);
  });
});
