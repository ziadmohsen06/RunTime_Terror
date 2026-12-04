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

  describe('photo links (https only)', () => {
    const photo = (photoUrl: unknown) =>
      service.addItem({ userId: USER, name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton', photoUrl: photoUrl as string });

    it('accepts an https link on add and on edit', async () => {
      expect((await photo('https://x.test/a.png')).photoUrl).toBe('https://x.test/a.png');
      const item = await add();
      expect((await service.updateItem(USER, item.id, { photoUrl: ' https://x.test/b.png ' })).photoUrl).toBe('https://x.test/b.png');
    });

    it('treats an empty link as no photo', async () => {
      expect((await photo('')).photoUrl).toBeUndefined();
      expect((await photo('   ')).photoUrl).toBeUndefined();
      const item = await photo('https://x.test/a.png');
      expect((await service.updateItem(USER, item.id, { photoUrl: '' })).photoUrl).toBeUndefined();
    });

    it.each(['http://x.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'ftp://x.test/a.png', 'not a url', 'x.test/a.png'])(
      'refuses %s with "Photo link must start with https://", on add and on edit',
      async (bad) => {
        await expect(photo(bad)).rejects.toThrow(new ValidationError('Photo link must start with https://'));
        const item = await add();
        await expect(service.updateItem(USER, item.id, { photoUrl: bad })).rejects.toThrow('Photo link must start with https://');
      }
    );

    it('refuses a photo link that is not text', async () => {
      await expect(photo(42)).rejects.toThrow('Photo URL must be text');
    });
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
