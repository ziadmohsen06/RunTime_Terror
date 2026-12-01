import { InMemoryItemRepository } from '../../../src/repositories/implementations/InMemoryItemRepository';
import { InMemoryLoadRepository } from '../../../src/repositories/implementations/InMemoryLoadRepository';
import { Item } from '../../../src/domain/entities/Item';
import { ItemStatus } from '../../../src/domain/enums/ItemStatus';
import { LaundryService } from '../../../src/services/laundry/LaundryService';
import { LoadSuggestionService } from '../../../src/services/laundry/LoadSuggestionService';
import { colorGroupOf } from '../../../src/services/laundry/groups/colorGroupOf';
import { fabricGroupOf } from '../../../src/services/laundry/groups/fabricGroupOf';
import { FakeCareRules, FakeIroningQueue, FakeStatusUpdater } from './fakes';

// Derived stories US-L12..US-L14: suggested loads, valid by construction, with the ironing preview.
describe('LoadSuggestionService', () => {
  let itemRepo: InMemoryItemRepository;
  let laundry: LaundryService;
  let suggestions: LoadSuggestionService;
  const USER = 1;

  async function add(color: string, fabric: string, userId = USER): Promise<Item> {
    return itemRepo.create({ userId, name: `${color} ${fabric}`, category: 'top', color, season: 'summer', fabric });
  }
  async function dirty(color: string, fabric: string, userId = USER): Promise<Item> {
    const item = await add(color, fabric, userId);
    await laundry.markDirty(userId, item.id);
    return item;
  }

  beforeEach(() => {
    itemRepo = new InMemoryItemRepository();
    const care = new FakeCareRules();
    laundry = new LaundryService(itemRepo, new InMemoryLoadRepository(), new FakeStatusUpdater(itemRepo), care, new FakeIroningQueue());
    suggestions = new LoadSuggestionService(laundry, care);
  });

  it('returns an empty list when nothing is dirty', async () => {
    await add('white', 'cotton'); // clean
    expect(await suggestions.suggest(USER)).toEqual([]);
  });

  it('suggests only dirty items', async () => {
    const d = await dirty('white', 'cotton');
    await add('white', 'cotton'); // clean
    const result = await suggestions.suggest(USER);
    expect(result.flatMap((s) => s.itemIds)).toEqual([d.id]);
  });

  it('does not suggest items that are already in a load', async () => {
    const a = await dirty('white', 'cotton');
    const b = await dirty('white', 'cotton');
    await laundry.createLoad(USER, [a.id]);
    const result = await suggestions.suggest(USER);
    expect(result.flatMap((s) => s.itemIds)).toEqual([b.id]);
  });

  it("never includes another user's items", async () => {
    const mine = await dirty('white', 'cotton');
    await dirty('white', 'cotton', 2);
    const result = await suggestions.suggest(USER);
    expect(result.flatMap((s) => s.itemIds)).toEqual([mine.id]);
  });

  it('describes each suggestion: label, groups, ids and items', async () => {
    const a = await dirty('white', 'cotton');
    const b = await dirty('beige', 'cotton');
    const [s] = await suggestions.suggest(USER);
    expect(s.label).toBe('Light / Regular');
    expect(s.colorGroup).toBe('light');
    expect(s.fabricGroup).toBe('regular');
    expect(s.itemIds).toEqual([a.id, b.id]);
    expect(s.items.map((i) => i.id)).toEqual([a.id, b.id]);
    expect(s.items[0]).toMatchObject({ name: 'white cotton', category: 'top', color: 'white', fabric: 'cotton', status: ItemStatus.DIRTY });
  });

  it('lists the items that will need ironing: linen and silk yes, cotton no', async () => {
    const cotton = await dirty('white', 'cotton');
    const linen = await dirty('white', 'linen');
    const silk = await dirty('navy', 'silk');
    const result = await suggestions.suggest(USER);
    const light = result.find((s) => s.colorGroup === 'light')!;
    const dark = result.find((s) => s.colorGroup === 'dark')!;
    expect(light.itemIds).toEqual([cotton.id, linen.id]);
    expect(light.needsIroning).toEqual([linen.id]);
    expect(dark.needsIroning).toEqual([silk.id]);
  });

  it('has an empty needsIroning when no item needs it', async () => {
    await dirty('white', 'cotton');
    expect((await suggestions.suggest(USER))[0].needsIroning).toEqual([]);
  });

  it('uses the same grouping functions as load validation', async () => {
    for (const [c, f] of [['white', 'cotton'], ['navy', 'denim'], ['blue', 'wool'], ['green', 'linen'], ['beige', 'silk'], ['black', 'cotton']]) {
      await dirty(c, f);
    }
    for (const s of await suggestions.suggest(USER)) {
      for (const i of s.items) {
        expect(colorGroupOf(i.color)).toBe(s.colorGroup);
        expect(fabricGroupOf(i.fabric)).toBe(s.fabricGroup);
      }
    }
  });

  it('every suggestion is accepted by the real createLoad', async () => {
    for (const [c, f] of [['white', 'cotton'], ['navy', 'denim'], ['blue', 'wool'], ['green', 'linen'], ['beige', 'silk'], ['black', 'cotton'], ['cream', 'cotton']]) {
      await dirty(c, f);
    }
    const result = await suggestions.suggest(USER);
    expect(result.length).toBeGreaterThan(1);
    for (const s of result) {
      const created = await laundry.createLoad(USER, s.itemIds);
      expect(created.itemIds).toEqual(s.itemIds);
    }
    expect(await suggestions.suggest(USER)).toEqual([]);
  });
});
