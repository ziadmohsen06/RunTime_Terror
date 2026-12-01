import { Item } from '../../domain/entities/Item';
import { ColorGroup } from '../../domain/enums/ColorGroup';
import { FabricGroup } from '../../domain/enums/FabricGroup';
import { groupDirtyItems } from './groupDirtyItems';
import { CareRules } from './ports';

/** What this service needs from Laundry. LaundryService already provides it. */
export interface DirtyItemSource {
  listDirtyItems(userId: number): Promise<Item[]>;
}

export interface LoadSuggestion {
  label: string;
  colorGroup: ColorGroup;
  fabricGroup: FabricGroup;
  itemIds: number[];
  items: Array<Pick<Item, 'id' | 'name' | 'category' | 'color' | 'fabric' | 'status'>>;
  /** Ids of the items in this suggestion that will go to the ironing queue after washing. */
  needsIroning: number[];
}

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * Imperative shell around groupDirtyItems: fetch the user's dirty items (these are never in a
 * load, because creating a load moves them to in_laundry), group them, and describe each group.
 * Read-only: it changes nothing. Loads are created through the normal create-load path.
 */
export class LoadSuggestionService {
  constructor(
    private readonly laundry: DirtyItemSource,
    private readonly careRules: CareRules
  ) {}

  async suggest(userId: number): Promise<LoadSuggestion[]> {
    const dirty = await this.laundry.listDirtyItems(userId);
    return groupDirtyItems(dirty).map((group) => ({
      label: `${capitalize(group.colorGroup)} / ${capitalize(group.fabricGroup)}`,
      colorGroup: group.colorGroup,
      fabricGroup: group.fabricGroup,
      itemIds: group.items.map((i) => i.id),
      items: group.items.map(({ id, name, category, color, fabric, status }) => ({ id, name, category, color, fabric, status })),
      needsIroning: group.items.filter((i) => this.careRules.needsIroning(i.fabric)).map((i) => i.id),
    }));
  }
}
