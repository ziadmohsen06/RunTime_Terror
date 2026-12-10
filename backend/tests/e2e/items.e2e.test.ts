import { authedAgent } from '../helpers/auth';
import { createApp } from '../../src/app';

describe('Items API (E2E)', () => {
  it('creates and lists items', async () => {
    const app = createApp();
    const api = await authedAgent(app);
    const body = { name: 'Shirt', category: 'top', color: 'white', season: 'summer', fabric: 'linen' };

    const created = await api.post('/items').send(body);
    expect(created.status).toBe(201);

    const list = await api.get('/items').query({ category: 'top' });
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });

  it('filters items ignoring letter case, as the Closet page does', async () => {
    const api = await authedAgent(createApp());
    await api.post('/items').send({ name: 'Shirt', category: 'Top', color: 'White', season: 'Summer', fabric: 'linen' });

    const list = await api.get('/items').query({ category: 'top', color: 'WHITE', season: 'summer' });

    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });

  it('filters items by fabric: contains, ignoring letter case, and with the other filters', async () => {
    const api = await authedAgent(createApp());
    await api.post('/items').send({ name: 'Tee', category: 'Tops', color: 'White', season: 'Summer', fabric: 'Organic cotton' });
    await api.post('/items').send({ name: 'Coat', category: 'Jackets', color: 'Black', season: 'Winter', fabric: 'wool' });

    const found = await api.get('/items').query({ fabric: 'COTTON' });
    expect(found.status).toBe(200);
    expect(found.body.map((i: { name: string }) => i.name)).toEqual(['Tee']);

    const none = await api.get('/items').query({ fabric: 'cotton', category: 'Jackets' });
    expect(none.body).toEqual([]);
    expect((await api.get('/items').query({ fabric: '' })).body).toHaveLength(2);
  });

  it('includes All Season items when filtering by one season', async () => {
    const api = await authedAgent(createApp());
    await api.post('/items').send({ name: 'Coat', category: 'Jackets', color: 'Black', season: 'Winter', fabric: 'wool' });
    await api.post('/items').send({ name: 'Jeans', category: 'Bottoms', color: 'Blue', season: 'All Season', fabric: 'denim' });
    await api.post('/items').send({ name: 'Shorts', category: 'Bottoms', color: 'Beige', season: 'Summer', fabric: 'linen' });

    const winter = await api.get('/items').query({ season: 'winter' });

    expect(winter.status).toBe(200);
    expect(winter.body.map((i: { name: string }) => i.name).sort()).toEqual(['Coat', 'Jeans']);
  });

  it('rejects a request without a token', async () => {
    const res = await (await import('supertest')).default(createApp()).get('/items');
    expect(res.status).toBe(401);
  });

  it('returns a consistent error for invalid input', async () => {
    const api = await authedAgent(createApp());
    const res = await api.post('/items').send({ category: 'top' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Item name is required');
  });

  it('filters items by status through the API', async () => {
    const app = createApp();
    const api = await authedAgent(app);

    await api.post('/items').send({
      name: 'Clean Shirt',
      category: 'top',
      color: 'white',
      season: 'summer',
      fabric: 'cotton',
    });

    const response = await api
      .get('/items')
      .query({ status: 'dirty' });

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(0);
  });


  describe('single item and status', () => {
    const body = { name: 'Shirt', category: 'top', color: 'white', season: 'summer', fabric: 'cotton' };

    it('gets one item by id', async () => {
      const app = createApp();
      const api = await authedAgent(app);
      const { body: created } = await api.post('/items').send(body);

      const res = await api.get(`/items/${created.id}`);

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Shirt');
    });

    it('returns 404 for a missing item and 400 for a bad id', async () => {
      const app = createApp();
      const api = await authedAgent(app);
      expect((await api.get('/items/99')).status).toBe(404);
      expect((await api.get('/items/abc')).status).toBe(400);
    });
  });
});