import { Item, NewItem } from '../../domain/entities/Item';
import { ItemStatus } from '../../domain/enums/ItemStatus';
import { IItemRepository, ItemFilter, ItemPatch } from '../interfaces/IItemRepository';

// Matches the SQLite repository, which compares these fields ignoring case.
function sameText(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

// TEMPORARY: replace with a database-backed repository (e.g. PostgresItemRepository).
export class InMemoryItemRepository implements IItemRepository {
  private items: Item[] = [];
  private nextId = 1;

  async create(newItem: NewItem): Promise<Item> {
    const item: Item = {
      ...newItem,
      id: this.nextId++,
      status: ItemStatus.CLEAN,
      createdAt: new Date(),
    };
    this.items.push(item);
    return item;
  }

  async findAll(userId: number, filter: ItemFilter = {}): Promise<Item[]> {
    return this.items.filter(
      (i) =>
        i.userId === userId &&
        (!filter.category || sameText(i.category, filter.category)) &&
        // Contains, ignoring letter case, like the SQLite LIKE filter ("Blue" finds "Light blue").
        (!filter.color || i.color.toLowerCase().includes(filter.color.toLowerCase())) &&
        (!filter.fabric || i.fabric.toLowerCase().includes(filter.fabric.toLowerCase())) &&
        // A season filter also finds items worn all year ("All Season").
        (!filter.season || sameText(i.season, filter.season) || sameText(i.season, 'All Season')) &&
        (!filter.status || i.status === filter.status)
    );
  }

  async update(id: number, patch: ItemPatch): Promise<Item | null> {
    const item = this.items.find((i) => i.id === id);
    if (!item) return null;
    const { photoUrl, ...fields } = patch;
    Object.assign(item, fields);
    if (photoUrl !== undefined) item.photoUrl = photoUrl ?? undefined;
    return item;
  }

  async delete(id: number): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    return this.items.length < before;
  }

  async findById(id: number): Promise<Item | null> {
    return this.items.find((i) => i.id === id) ?? null;
  }
  async updateStatus(
  id: number,
  status: ItemStatus
): Promise<Item | null> {
  const item = await this.findById(id);

  if (!item) {
    return null;
  }

  item.status = status;
  return item;
  }
}
