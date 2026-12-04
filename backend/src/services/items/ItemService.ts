import { Item, NewItem } from '../../domain/entities/Item';
import { NotFoundError, ValidationError } from '../../domain/errors/AppError';
import { IItemRepository, ItemFilter, ItemPatch } from '../../repositories/interfaces/IItemRepository';
import { ConflictError } from '../../domain/errors/ConflictError';
import { ItemReferenceCleaner } from './ItemReferenceCleaner';

const REQUIRED_FIELDS = ['name', 'category', 'color', 'season', 'fabric'] as const;

/**
 * A photo link must be a full https address. Empty (or missing) means no photo, returned as null.
 * Anything else (http, javascript:, data:, not a URL) is refused with a clear message.
 */
function checkPhotoUrl(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new ValidationError('Photo URL must be text');
  const text = value.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new ValidationError('Photo link must start with https://');
  }
  if (url.protocol !== 'https:') throw new ValidationError('Photo link must start with https://');
  return text;
}
import { ItemStatus } from '../../domain/enums/ItemStatus';//added

export class ItemService {
  private readonly cleaners: ItemReferenceCleaner[] = [];

  constructor(private readonly repo: IItemRepository) {}

  async addItem(data: NewItem): Promise<Item> {
    if (!Number.isInteger(data.userId) || data.userId <= 0) {
      throw new ValidationError('Valid user ID is required');
    }
    if (!data.name || !data.name.trim()) {
      throw new ValidationError('Item name is required');
    }
    if (!data.category || !data.category.trim()) {
      throw new ValidationError('Item category is required');
    }
    if (!data.color || !data.color.trim()) {
  throw new ValidationError('Item color is required');
}

if (!data.season || !data.season.trim()) {
  throw new ValidationError('Item season is required');
}

if (!data.fabric || !data.fabric.trim()) {
  throw new ValidationError('Item fabric is required');
}
    const photoUrl = checkPhotoUrl(data.photoUrl);
    return this.repo.create({ ...data, name: data.name.trim(), photoUrl: photoUrl ?? undefined });
  }

  /** Other modules register here so deleting an item also cleans up what points at it. */
  registerCleaner(cleaner: ItemReferenceCleaner): void {
    this.cleaners.push(cleaner);
  }

  /**
   * Edits the given fields. Another user's item counts as not found. Color and fabric decide which
   * laundry load an item may join, so they can only change while the item is clean or dirty.
   */
  async updateItem(userId: number, id: number, patch: Record<string, unknown>): Promise<Item> {
    const item = await this.ownedItem(userId, id);
    if ('status' in patch) throw new ValidationError('Status cannot be edited here');

    const changes: ItemPatch = {};
    for (const field of REQUIRED_FIELDS) {
      if (patch[field] === undefined) continue;
      const value = typeof patch[field] === 'string' ? (patch[field] as string).trim() : '';
      if (!value) throw new ValidationError(`Item ${field} is required`);
      changes[field] = value;
    }
    if (patch.photoUrl !== undefined) {
      changes.photoUrl = checkPhotoUrl(patch.photoUrl);
    }
    if (Object.keys(changes).length === 0) throw new ValidationError('Nothing to update');

    const locked = changes.color !== undefined || changes.fabric !== undefined;
    if (locked && item.status !== ItemStatus.CLEAN && item.status !== ItemStatus.DIRTY) {
      throw new ConflictError('Color and fabric can only be changed while the item is clean or dirty');
    }
    const updated = await this.repo.update(id, changes);
    if (!updated) throw new NotFoundError(`Item with ID ${id} not found`);
    return updated;
  }

  /** Cleans up everything that points at the item, then deletes it. If a cleaner fails the item stays. */
  async deleteItem(userId: number, id: number): Promise<void> {
    await this.ownedItem(userId, id);
    for (const cleaner of this.cleaners) await cleaner.removeItem(userId, id);
    await this.repo.delete(id);
  }

  private async ownedItem(userId: number, id: number): Promise<Item> {
    const item = await this.repo.findById(id);
    if (!item || item.userId !== userId) throw new NotFoundError(`Item with ID ${id} not found`);
    return item;
  }

  async listItems(userId: number, filter?: ItemFilter): Promise<Item[]> {
    return this.repo.findAll(userId, filter);
  }
  async getById(id: number): Promise<Item | null> {//added
  return this.repo.findById(id);
  }
    async updateStatus( //finds item and updates status
    id: number,
    status: ItemStatus
  ): Promise<Item> {
    const item = await this.repo.updateStatus(id, status);

    if (!item) {
      throw new NotFoundError(`Item with ID ${id} not found`);
    }

    return item;
  }
}
