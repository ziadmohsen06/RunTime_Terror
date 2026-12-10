
import Database from 'better-sqlite3';
import { SqliteItemRepository } from '../../../src/repositories/implementations/SqliteItemRepository';
import { initRecurringSchema } from '../../../src/repositories/implementations/sqlite/recurringSchema';
import { ItemStatus } from '../../../src/domain/enums/ItemStatus';

describe('SqliteItemRepository', () => {
  let db: Database.Database;
  let repository: SqliteItemRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    initRecurringSchema(db);
    repository = new SqliteItemRepository(db);
  });

  afterEach(() => {
    db.close();
  });

  it('creates an item with CLEAN status', async () => {
    const item = await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    expect(item.id).toBeGreaterThan(0);
    expect(item.status).toBe('clean');
    expect(item.name).toBe('Blue shirt');
    expect(item.createdAt).toBeInstanceOf(Date);
  });

  it('filters items by category', async () => {
    await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    await repository.create({
      userId: 1,
      name: 'Red trousers',
      category: 'trousers',
      color: 'red',
      season: 'winter',
      fabric: 'wool',
    });

    const items = await repository.findAll(1, { category: 'shirt' });

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Blue shirt');
  });

  it('updates an item status', async () => {
    const item = await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    const updated = await repository.updateStatus(item.id, ItemStatus.DIRTY);

    expect(updated?.status).toBe('dirty');
  });

  it('returns null when an item does not exist', async () => {
    const item = await repository.findById(99999);

    expect(item).toBeNull();
  });

    it('filters items by color', async () => {
    await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    await repository.create({
      userId: 1,
      name: 'Red shirt',
      category: 'shirt',
      color: 'red',
      season: 'summer',
      fabric: 'cotton',
    });

    const items = await repository.findAll(1, { color: 'blue' });

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Blue shirt');
  });

  it('filters items by season', async () => {
    await repository.create({
      userId: 1,
      name: 'Summer shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    await repository.create({
      userId: 1,
      name: 'Winter coat',
      category: 'coat',
      color: 'black',
      season: 'winter',
      fabric: 'wool',
    });

    const items = await repository.findAll(1, { season: 'winter' });

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Winter coat');
  });

  it('filters items by status', async () => {
    const item = await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    await repository.updateStatus(item.id, ItemStatus.DIRTY);

    const items = await repository.findAll(1, {
      status: ItemStatus.DIRTY,
    });

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Blue shirt');
  });

  it('returns only items belonging to the requested user', async () => {
    await repository.create({
      userId: 1,
      name: 'User 1 shirt',
      category: 'shirt',
      color: 'blue',
      season: 'summer',
      fabric: 'cotton',
    });

    await repository.create({
      userId: 2,
      name: 'User 2 shirt',
      category: 'shirt',
      color: 'red',
      season: 'summer',
      fabric: 'cotton',
    });

    const items = await repository.findAll(1);

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('User 1 shirt');
    });
  it('filters by category, color and season ignoring letter case', async () => {
    await repository.create({
      userId: 1,
      name: 'Blue shirt',
      category: 'Shirt',
      color: 'Blue',
      season: 'Summer',
      fabric: 'cotton',
    });

    const items = await repository.findAll(1, { category: 'SHIRT', color: 'blue', season: 'SUMMER' });

    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Blue shirt');
  });
});

// The color filter is a case-insensitive "contains" match, and the same in the in-memory repository.
import { InMemoryItemRepository } from '../../../src/repositories/implementations/InMemoryItemRepository';

type Made = { repo: any; close: () => void };
const BACKSLASH = String.fromCharCode(92);
const makers: [string, () => Made][] = [
  ['SqliteItemRepository', () => {
    const db = new Database(':memory:');
    initRecurringSchema(db);
    return { repo: new SqliteItemRepository(db), close: () => { db.close(); } };
  }],
  ['InMemoryItemRepository', () => ({ repo: new InMemoryItemRepository(), close: () => undefined })],
];

// The fabric filter works like the color filter: contains, ignoring letter case, text taken literally.
describe.each(makers)('%s fabric filter', (_name, make) => {
  const base = { userId: 1, category: 'Tops', season: 'Summer', color: 'white' };
  let repo: any;
  let close: () => void;

  beforeEach(async () => {
    ({ repo, close } = make());
    await repo.create({ ...base, name: 'Tee', fabric: 'Organic cotton' });
    await repo.create({ ...base, name: 'Suit', fabric: 'wool' });
    await repo.create({ ...base, name: 'Blend', fabric: '50% poly_blend' });
    await repo.create({ ...base, name: 'Slash', fabric: 'silk' + BACKSLASH + 'satin' });
    await repo.create({ ...base, userId: 2, name: 'Other', fabric: 'cotton' });
  });
  afterEach(() => close());

  const names = async (fabric: string) => (await repo.findAll(1, { fabric })).map((i: any) => i.name).sort();

  it('finds a fabric that contains the text, ignoring letter case, for this user only', async () => {
    expect(await names('COTTON')).toEqual(['Tee']);
    expect(await names('ool')).toEqual(['Suit']);
    expect(await names('o')).toEqual(['Blend', 'Suit', 'Tee']);
  });

  it('treats %, _ and the backslash as ordinary characters', async () => {
    expect(await names('%')).toEqual(['Blend']);
    expect(await names('y_b')).toEqual(['Blend']);
    expect(await names('y b')).toEqual([]);
    expect(await names(BACKSLASH)).toEqual(['Slash']);
  });

  it('works together with the other filters', async () => {
    expect(await repo.findAll(1, { fabric: 'o', category: 'Shoes' })).toEqual([]);
    expect((await repo.findAll(1, { fabric: 'wool', color: 'WHITE' })).map((i: any) => i.name)).toEqual(['Suit']);
  });
});

describe.each(makers)('%s color filter', (_name, make) => {
  const base = { userId: 1, category: 'Tops', season: 'Summer', fabric: 'cotton' };
  let repo: any;
  let close: () => void;

  beforeEach(async () => {
    ({ repo, close } = make());
    await repo.create({ ...base, name: 'Light', color: 'Light blue' });
    await repo.create({ ...base, name: 'Navy', color: 'Navy' });
    await repo.create({ ...base, name: 'Percent', color: '100% red' });
    await repo.create({ ...base, name: 'Under', color: 'off_white' });
    await repo.create({ ...base, name: 'Slash', color: 'grey' + BACKSLASH + 'black' });
  });
  afterEach(() => close());

  const names = async (color: string) => (await repo.findAll(1, { color })).map((i: any) => i.name).sort();

  it('finds a color that contains the text, ignoring letter case', async () => {
    expect(await names('Blue')).toEqual(['Light']);
    expect(await names('NAV')).toEqual(['Navy']);
    expect(await names('e')).toEqual(['Light', 'Percent', 'Slash', 'Under']);
  });

  it('treats %, _ and the backslash as ordinary characters', async () => {
    expect(await names('%')).toEqual(['Percent']);
    expect(await names('_')).toEqual(['Under']);
    expect(await names('f_w')).toEqual(['Under']);
    expect(await names('off w')).toEqual([]);
    expect(await names(BACKSLASH)).toEqual(['Slash']);
    expect(await names('y' + BACKSLASH + 'b')).toEqual(['Slash']);
  });
});
