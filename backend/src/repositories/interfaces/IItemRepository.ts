import { Item, NewItem } from '../../domain/entities/Item';
import { ItemStatus } from '../../domain/enums/ItemStatus';//added

export interface ItemFilter {
  category?: string;
  color?: string;
  fabric?: string;
  season?: string;
  status?: ItemStatus;

}

/** The fields a user may edit. Status is not one of them: it only changes through Laundry and Ironing. */
export interface ItemPatch {
  name?: string;
  category?: string;
  color?: string;
  season?: string;
  fabric?: string;
  photoUrl?: string | null;
}

// Services depend on this interface, never on a concrete class (Dependency Inversion).
export interface IItemRepository {
  create(item: NewItem): Promise<Item>;
  findAll(userId: number, filter?: ItemFilter): Promise<Item[]>;
  findById(id: number): Promise<Item | null>;
  updateStatus(id: number, status: ItemStatus): Promise<Item | null>;
  /** Changes only the given fields. A null photoUrl clears the photo. Null when the item is missing. */
  update(id: number, patch: ItemPatch): Promise<Item | null>;
  /** True when the item existed. */
  delete(id: number): Promise<boolean>;
}
