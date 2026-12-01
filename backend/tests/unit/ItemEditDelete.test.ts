import { InMemoryItemRepository } from '../../src/repositories/implementations/InMemoryItemRepository';
import { ItemStatus } from '../../src/domain/enums/ItemStatus';
import { ConflictError } from '../../src/domain/errors/ConflictError';
import { NotFoundError, ValidationError } from '../../src/domain/errors/AppError';
import { ItemService } from '../../src/services/items/ItemService';
import { ItemReferenceCleaner } from '../../src/services/items/ItemReferenceCleaner';

// Derived stories US-I9 (edit an item) and US-I10 (delete an item and clean up after it).
describe('ItemService edit and delete', () => {
  let repo: InMemoryItemRepository;
  let service: ItemService;
  const USER = 1;
  const add = (userId = USER) =>
    service.addItem({ userId, name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton' });

  beforeEach(() => {
    repo = new InMemoryItemRepository();
    service = new ItemService(repo);
  });

  describe('updateItem', () => {
    it('changes the given fields and trims text', async () => {
      const item = await add();
      const updated = await service.updateItem(USER, item.id, { name: '  Blue tee ', color: 'blue', photoUrl: 'https://x.test/a.png' });
      expect(updated).toMatchObject({ id: item.id, name: 'Blue tee', color: 'blue', photoUrl: 'https://x.test/a.png', fabric: 'cotton' });
    });

    it('clears the photo with an empty string', async () => {
      const item = await add();
      await service.updateItem(USER, item.id, { photoUrl: 'https://x.test/a.png' });
      expect((await service.updateItem(USER, item.id, { photoUrl: '' })).photoUrl).toBeUndefined();
    });

    it.each(['name', 'category', 'color', 'season', 'fabric'])('rejects a blank %s and changes nothing', async (field) => {
      const item = await add();
      await expect(service.updateItem(USER, item.id, { [field]: '   ' })).rejects.toBeInstanceOf(ValidationError);
      expect(await service.getById(item.id)).toMatchObject({ name: 'Tee', color: 'white' });
    });

    it('rejects an empty update', async () => {
      const item = await add();
      await expect(service.updateItem(USER, item.id, {})).rejects.toThrow('Nothing to update');
    });

    it('never changes the status', async () => {
      const item = await add();
      await expect(service.updateItem(USER, item.id, { status: 'dirty' } as never)).rejects.toBeInstanceOf(ValidationError);
      expect((await service.getById(item.id))!.status).toBe(ItemStatus.CLEAN);
    });

    it('treats another user\'s item as not found', async () => {
      const item = await add(2);
      await expect(service.updateItem(USER, item.id, { name: 'x' })).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.updateItem(USER, 99, { name: 'x' })).rejects.toBeInstanceOf(NotFoundError);
    });

    it.each([ItemStatus.IN_LAUNDRY, ItemStatus.WASHING, ItemStatus.DRYING, ItemStatus.IRONING])(
      'locks color and fabric while the item is %s, but still allows the name',
      async (status) => {
        const item = await add();
        await repo.updateStatus(item.id, status);
        await expect(service.updateItem(USER, item.id, { color: 'navy' })).rejects.toBeInstanceOf(ConflictError);
        await expect(service.updateItem(USER, item.id, { fabric: 'silk' })).rejects.toBeInstanceOf(ConflictError);
        expect((await service.updateItem(USER, item.id, { name: 'Renamed' })).name).toBe('Renamed');
      }
    );

    it('allows color and fabric for clean and dirty items', async () => {
      const item = await add();
      await repo.updateStatus(item.id, ItemStatus.DIRTY);
      expect(await service.updateItem(USER, item.id, { color: 'navy', fabric: 'silk' })).toMatchObject({ color: 'navy', fabric: 'silk' });
    });
  });

  describe('deleteItem', () => {
    it('removes the item and runs every cleaner with the user and item id', async () => {
      const calls: string[] = [];
      const cleaner = (name: string): ItemReferenceCleaner => ({ removeItem: async (u, i) => void calls.push(`${name}:${u}:${i}`) });
      service.registerCleaner(cleaner('outfits'));
      service.registerCleaner(cleaner('loads'));
      const item = await add();
      await service.deleteItem(USER, item.id);
      expect(await service.getById(item.id)).toBeNull();
      expect(calls).toEqual([`outfits:${USER}:${item.id}`, `loads:${USER}:${item.id}`]);
    });

    it('treats another user\'s or a missing item as not found, and cleans nothing', async () => {
      const removeItem = jest.fn();
      service.registerCleaner({ removeItem });
      const item = await add(2);
      await expect(service.deleteItem(USER, item.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.deleteItem(USER, 99)).rejects.toBeInstanceOf(NotFoundError);
      expect(removeItem).not.toHaveBeenCalled();
      expect(await service.getById(item.id)).not.toBeNull();
    });

    it('keeps the item when a cleaner fails, so it can be retried', async () => {
      service.registerCleaner({ removeItem: async () => { throw new Error('boom'); } });
      const item = await add();
      await expect(service.deleteItem(USER, item.id)).rejects.toThrow('boom');
      expect(await service.getById(item.id)).not.toBeNull();
    });
  });
});
