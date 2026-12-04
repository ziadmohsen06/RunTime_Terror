import request from 'supertest';
import { createApp } from '../../src/app';
import { AuthedAgent, authedAgent } from '../helpers/auth';

// Derived stories US-L12..US-L17: smart wash scheduling (suggested loads).
describe('Suggested loads API (E2E)', () => {
  let app: ReturnType<typeof createApp>;
  let api: AuthedAgent;

  const addItem = async (agent: AuthedAgent, color: string, fabric: string) => {
    const res = await agent.post('/items').send({ name: `${color} ${fabric}`, category: 'top', color, season: 'summer', fabric });
    return res.body.id as number;
  };
  const dirty = async (agent: AuthedAgent, color: string, fabric: string) => {
    const id = await addItem(agent, color, fabric);
    await agent.post(`/laundry/items/${id}/dirty`);
    return id;
  };
  const suggested = async (agent: AuthedAgent = api) => agent.get('/laundry/suggested-loads');
  const idsOf = (body: Array<{ itemIds: number[] }>) => body.flatMap((s) => s.itemIds);

  beforeEach(async () => {
    app = createApp();
    api = await authedAgent(app);
  });

  it('returns 401 without a token, and for a bad token', async () => {
    const none = await request(app).get('/laundry/suggested-loads');
    expect(none.status).toBe(401);
    expect(typeof none.body.error.message).toBe('string');
    const bad = await request(app).get('/laundry/suggested-loads').set('Authorization', 'Bearer not.a.token');
    expect(bad.status).toBe(401);
  });

  it('returns 200 and an empty list when nothing is dirty', async () => {
    await addItem(api, 'white', 'cotton');
    const res = await suggested();
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns 200 with suggestions grouped by color and fabric group', async () => {
    const a = await dirty(api, 'white', 'cotton');
    const b = await dirty(api, 'beige', 'linen');
    const c = await dirty(api, 'navy', 'denim');
    const res = await suggested();
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ label: 'Light / Regular', colorGroup: 'light', fabricGroup: 'regular', itemIds: [a, b], needsIroning: [b] });
    expect(res.body[0].items.map((i: { id: number }) => i.id)).toEqual([a, b]);
    expect(res.body[1]).toMatchObject({ colorGroup: 'dark', fabricGroup: 'heavy', itemIds: [c], needsIroning: [] });
  });

  it("never shows another user's items", async () => {
    const mine = await dirty(api, 'white', 'cotton');
    const other = await authedAgent(app);
    const theirs = await dirty(other, 'white', 'cotton');
    expect(idsOf((await suggested()).body)).toEqual([mine]);
    expect(idsOf((await suggested(other)).body)).toEqual([theirs]);
  });

  it('does not suggest items already in a load', async () => {
    const a = await dirty(api, 'white', 'cotton');
    const b = await dirty(api, 'white', 'cotton');
    await api.post('/laundry/loads').send({ itemIds: [a] });
    expect(idsOf((await suggested()).body)).toEqual([b]);
  });

  it('never suggests clean, in_laundry, washing, drying or ironing items', async () => {
    await addItem(api, 'white', 'cotton'); // clean
    const washing = await dirty(api, 'white', 'cotton');
    const ironing = await dirty(api, 'white', 'linen');
    const inLaundry = await dirty(api, 'white', 'cotton');
    const dirtyOne = await dirty(api, 'white', 'cotton');
    const l1 = await api.post('/laundry/loads').send({ itemIds: [washing] });
    const l2 = await api.post('/laundry/loads').send({ itemIds: [ironing] });
    await api.post('/laundry/loads').send({ itemIds: [inLaundry] });
    // One machine: finish load 2 first (linen is then in ironing), then start load 1 (washing).
    for (let i = 0; i < 3; i++) await api.post(`/laundry/loads/${l2.body.id}/advance`);
    await api.post(`/laundry/loads/${l1.body.id}/advance`);
    const statuses = (await api.get('/items')).body.map((i: { status: string }) => i.status);
    expect(statuses).toEqual(expect.arrayContaining(['clean', 'washing', 'ironing', 'in_laundry', 'dirty']));
    expect(idsOf((await suggested()).body)).toEqual([dirtyOne]);
  });

  it('an item removed from a pending load is suggested again', async () => {
    const a = await dirty(api, 'white', 'cotton');
    const load = await api.post('/laundry/loads').send({ itemIds: [a] });
    expect((await suggested()).body).toEqual([]);
    await api.delete(`/laundry/loads/${load.body.id}/items/${a}`);
    expect(idsOf((await suggested()).body)).toEqual([a]);
  });

  it('creating a load from every returned suggestion succeeds, and leaves nothing to suggest', async () => {
    for (const [c, f] of [['white', 'cotton'], ['navy', 'denim'], ['blue', 'wool'], ['green', 'linen'], ['beige', 'silk'], ['black', 'cotton'], ['cream', 'cotton']]) {
      await dirty(api, c, f);
    }
    const res = await suggested();
    expect(res.body.length).toBeGreaterThan(1);
    for (const s of res.body) {
      const created = await api.post('/laundry/loads').send({ itemIds: s.itemIds });
      expect(created.status).toBe(201);
      expect(created.body.colorGroup).toBe(s.colorGroup);
      expect(created.body.fabricGroup).toBe(s.fabricGroup);
    }
    expect((await suggested()).body).toEqual([]);
  });

  it('the needsIroning items really go to the ironing queue when the load is done', async () => {
    await dirty(api, 'white', 'cotton');
    const linen = await dirty(api, 'white', 'linen');
    const [s] = (await suggested()).body;
    expect(s.needsIroning).toEqual([linen]);
    const load = await api.post('/laundry/loads').send({ itemIds: s.itemIds });
    for (let i = 0; i < 3; i++) await api.post(`/laundry/loads/${load.body.id}/advance`);
    const queue = await api.get('/ironing');
    expect(queue.body.map((q: { item: { id: number } }) => q.item.id)).toEqual([linen]);
  });

  it('existing laundry routes still work next to it', async () => {
    const id = await addItem(api, 'white', 'cotton');
    expect((await api.post(`/laundry/items/${id}/dirty`)).status).toBe(200);
    expect((await api.get('/laundry/dirty-items')).body).toHaveLength(1);
    const created = await api.post('/laundry/loads').send({ itemIds: [id] });
    expect(created.status).toBe(201);
    expect((await api.get('/laundry/loads')).body).toHaveLength(1);
    expect((await api.post(`/laundry/loads/${created.body.id}/advance`)).status).toBe(200);
    expect((await api.delete(`/laundry/loads/${created.body.id}/items/${id}`)).status).toBe(409);
  });
});
