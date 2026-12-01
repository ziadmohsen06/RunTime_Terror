import { Item } from '../../domain/entities/Item';
import { ColorGroup } from '../../domain/enums/ColorGroup';
import { FabricGroup } from '../../domain/enums/FabricGroup';
import { colorGroupOf } from './groups/colorGroupOf';
import { fabricGroupOf } from './groups/fabricGroupOf';

export interface ItemGroup {
  colorGroup: ColorGroup;
  fabricGroup: FabricGroup;
  items: Item[];
}

/**
 * Declarative core of smart wash scheduling: pure, no I/O, never changes its input.
 * Items go together when they have the same color group AND fabric group, which is the exact
 * rule LaundryService.createLoad checks, so every group is a load the server accepts.
 * Order: largest group first, then color group name, then fabric group name; items by id.
 */
export function groupDirtyItems(items: readonly Item[]): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const item of items) {
    const colorGroup = colorGroupOf(item.color);
    const fabricGroup = fabricGroupOf(item.fabric);
    const key = `${colorGroup}|${fabricGroup}`;
    const group = groups.get(key) ?? { colorGroup, fabricGroup, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, items: [...g.items].sort((a, b) => a.id - b.id) }))
    .sort(
      (a, b) =>
        b.items.length - a.items.length ||
        a.colorGroup.localeCompare(b.colorGroup) ||
        a.fabricGroup.localeCompare(b.fabricGroup)
    );
}
