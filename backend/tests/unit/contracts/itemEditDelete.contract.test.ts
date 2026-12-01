import Database from 'better-sqlite3';
import { InMemoryItemRepository } from '../../../src/repositories/implementations/InMemoryItemRepository';
import { InMemoryLoadRepository } from '../../../src/repositories/implementations/InMemoryLoadRepository';
import { InMemoryOutfitRepository } from '../../../src/repositories/implementations/InMemoryOutfitRepository';
import { InMemoryWearLogRepository } from '../../../src/repositories/implementations/InMemoryWearLogRepository';
import { SqliteItemRepository } from '../../../src/repositories/implementations/SqliteItemRepository';
import { SqliteLoadRepository } from '../../../src/repositories/implementations/SqliteLoadRepository';
import { SqliteOutfitRepository } from '../../../src/repositories/implementations/SqliteOutfitRepository';
import { SqliteWearLogRepository } from '../../../src/repositories/implementations/SqliteWearLogRepository';
import { initLoadSchema } from '../../../src/repositories/implementations/sqlite/loadSchema';
import { initOutfitSchema } from '../../../src/repositories/implementations/sqlite/outfitSchema';
import { initRecurringSchema } from '../../../src/repositories/implementations/sqlite/recurringSchema';
import { initWearLogSchema } from '../../../src/repositories/implementations/sqlite/wearLogSchema';
import { ColorGroup } from '../../../src/domain/enums/ColorGroup';
import { FabricGroup } from '../../../src/domain/enums/FabricGroup';
import { LoadStage } from '../../../src/domain/enums/LoadStage';
import { ItemStatus } from '../../../src/domain/enums/ItemStatus';
import { IItemRepository } from '../../../src/repositories/interfaces/IItemRepository';
import { ILoadRepository } from '../../../src/repositories/interfaces/ILoadRepository';
import { IOutfitRepository } from '../../../src/repositories/interfaces/IOutfitRepository';
import { IWearLogRepository } from '../../../src/repositories/interfaces/IWearLogRepository';

// Derived stories US-I9 (edit an item) and US-I10 (delete an item and clean up after it):
// both implementations of each repository must behave the same.

function itemContract(name: string, make: () => IItemRepository) {
  describe(`${name} update and delete`, () => {
    let repo: IItemRepository;
    const base = { userId: 1, name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton' };
    beforeEach(() => (repo = make()));

    it('updates only the given fields and keeps id, owner and status', async () => {
      const item = await repo.create(base);
      await repo.updateStatus(item.id, ItemStatus.DIRTY);
      const updated = await repo.update(item.id, { name: 'Linen tee', fabric: 'linen' });
      expect(updated).toMatchObject({ id: item.id, userId: 1, name: 'Linen tee', fabric: 'linen', color: 'white', status: 'dirty' });
      expect(await repo.findById(item.id)).toMatchObject({ name: 'Linen tee', fabric: 'linen' });
    });

    it('sets and clears the photo url', async () => {
      const item = await repo.create(base);
      expect((await repo.update(item.id, { photoUrl: 'https://x.test/a.png' }))!.photoUrl).toBe('https://x.test/a.png');
      expect((await repo.update(item.id, { photoUrl: null }))!.photoUrl).toBeUndefined();
    });

    it('returns null when updating a missing item', async () => {
      expect(await repo.update(99, { name: 'x' })).toBeNull();
    });

    it('deletes an item, and says whether it existed', async () => {
      const item = await repo.create(base);
      const other = await repo.create({ ...base, name: 'Other' });
      expect(await repo.delete(item.id)).toBe(true);
      expect(await repo.findById(item.id)).toBeNull();
      expect(await repo.findById(other.id)).not.toBeNull();
      expect(await repo.delete(item.id)).toBe(false);
    });
  });
}

itemContract('InMemoryItemRepository', () => new InMemoryItemRepository());
itemContract('SqliteItemRepository', () => {
  const db = new Database(':memory:');
  initRecurringSchema(db);
  return new SqliteItemRepository(db);
});

function outfitContract(name: string, make: () => IOutfitRepository) {
  describe(`${name} removeItem`, () => {
    let repo: IOutfitRepository;
    beforeEach(() => (repo = make()));
    const outfit = (itemIds: number[], userId = 1) => repo.create({ userId, name: 'Look', itemIds, occasion: null, season: null });

    it('takes the item out of every outfit and keeps the order of the rest', async () => {
      await outfit([3, 1, 2]);
      await outfit([1, 4]);
      await outfit([5]);
      await repo.removeItem(1);
      const all = await repo.findAll(1);
      expect(all.map((o) => o.itemIds).sort()).toEqual([[3, 2], [4], [5]].sort());
    });

    it('deletes an outfit that is left with no items', async () => {
      await outfit([1]);
      await repo.removeItem(1);
      expect(await repo.findAll(1)).toEqual([]);
    });

    it('does nothing for an item that is in no outfit', async () => {
      const o = await outfit([1, 2]);
      await repo.removeItem(9);
      expect((await repo.findAll(1))[0].itemIds).toEqual(o.itemIds);
    });
  });
}
outfitContract('InMemoryOutfitRepository', () => new InMemoryOutfitRepository());
outfitContract('SqliteOutfitRepository', () => {
  const db = new Database(':memory:');
  initOutfitSchema(db);
  return new SqliteOutfitRepository(db);
});

function wearLogContract(name: string, make: () => IWearLogRepository) {
  describe(`${name} removeItem`, () => {
    let repo: IWearLogRepository;
    beforeEach(() => (repo = make()));

    it('takes the item out of every log and keeps the order of the rest', async () => {
      await repo.create({ userId: 1, itemIds: [3, 1, 2], wornOn: '2026-11-01' });
      await repo.create({ userId: 2, itemIds: [1, 7], wornOn: '2026-11-02' });
      await repo.removeItem(1);
      expect((await repo.findAll(1))[0].itemIds).toEqual([3, 2]);
      expect((await repo.findAll(2))[0].itemIds).toEqual([7]);
    });

    it('deletes a log that is left with no items', async () => {
      await repo.create({ userId: 1, itemIds: [1], wornOn: '2026-11-01' });
      await repo.removeItem(1);
      expect(await repo.findAll(1)).toEqual([]);
    });
  });
}
wearLogContract('InMemoryWearLogRepository', () => new InMemoryWearLogRepository());
wearLogContract('SqliteWearLogRepository', () => {
  const db = new Database(':memory:');
  initWearLogSchema(db);
  return new SqliteWearLogRepository(db);
});

function loadContract(name: string, make: () => ILoadRepository) {
  describe(`${name} removeItem`, () => {
    let repo: ILoadRepository;
    beforeEach(() => (repo = make()));
    const load = (itemIds: number[], stage = LoadStage.PENDING) =>
      repo.create({ userId: 1, itemIds, colorGroup: ColorGroup.LIGHT, fabricGroup: FabricGroup.REGULAR, stage });

    it('takes the item out of its loads, whatever the stage, and keeps the rest', async () => {
      const a = await load([1, 2, 3], LoadStage.WASHING);
      const b = await load([1, 4], LoadStage.DONE);
      await repo.removeItem(1);
      expect((await repo.findById(a.id))!.itemIds).toEqual([2, 3]);
      expect((await repo.findById(a.id))!.stage).toBe(LoadStage.WASHING);
      expect((await repo.findById(b.id))!.itemIds).toEqual([4]);
      expect(await repo.findActiveByItemId(1)).toBeNull();
    });

    it('deletes a load that is left with no items', async () => {
      const a = await load([1]);
      await repo.removeItem(1);
      expect(await repo.findById(a.id)).toBeNull();
    });
  });
}
loadContract('InMemoryLoadRepository', () => new InMemoryLoadRepository());
loadContract('SqliteLoadRepository', () => {
  const db = new Database(':memory:');
  initLoadSchema(db);
  return new SqliteLoadRepository(db);
});
