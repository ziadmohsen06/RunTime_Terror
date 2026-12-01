import Database from 'better-sqlite3';
import request from 'supertest';
import { createApp } from '../../src/app';
import { initRecurringSchema } from '../../src/repositories/implementations/sqlite/recurringSchema';
import { AuthedAgent, authedAgent } from '../helpers/auth';

// Derived stories US-I9 (edit an item) and US-I10 (delete an item and clean up after it).
function suite(label: string, makeApp: () => ReturnType<typeof createApp>) {
  describe(`Items edit and delete API (E2E, ${label})`, () => {
    let app: ReturnType<typeof createApp>;
    let api: AuthedAgent;

    const add = async (agent: AuthedAgent, over: Record<string, unknown> = {}) =>
      (await agent.post('/items').send({ name: 'Tee', category: 'Tops', color: 'white', season: 'Summer', fabric: 'cotton', ...over })).body
        .id as number;
    const dirty = async (id: number) => api.post(`/laundry/items/${id}/dirty`);

    beforeEach(async () => {
      app = makeApp();
      api = await authedAgent(app);
    });

    describe('PATCH /items/:id', () => {
      it('edits fields and returns the item', async () => {
        const id = await add(api);
        const res = await api.patch(`/items/${id}`).send({ name: 'Blue tee', color: 'blue', photoUrl: 'https://x.test/a.png' });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ id, name: 'Blue tee', color: 'blue', photoUrl: 'https://x.test/a.png', status: 'clean' });
        expect((await api.get(`/items/${id}`)).body.name).toBe('Blue tee');
      });

      it('returns 400 for a blank field, an empty body, a bad id or a status change', async () => {
        const id = await add(api);
        expect((await api.patch(`/items/${id}`).send({ name: ' ' })).status).toBe(400);
        expect((await api.patch(`/items/${id}`).send({})).status).toBe(400);
        expect((await api.patch(`/items/${id}`).send({ status: 'dirty' })).status).toBe(400);
        expect((await api.patch('/items/abc').send({ name: 'x' })).status).toBe(400);
      });

      it('returns 404 for a missing item and for another user\'s item', async () => {
        const other = await authedAgent(app);
        const theirs = await add(other);
        expect((await api.patch(`/items/${theirs}`).send({ name: 'x' })).status).toBe(404);
        expect((await api.patch('/items/9999').send({ name: 'x' })).status).toBe(404);
        expect((await other.get(`/items/${theirs}`)).body.name).toBe('Tee');
      });

      it('returns 409 for color or fabric while the item is in the laundry, but allows the name', async () => {
        const id = await add(api);
        await dirty(id);
        await api.post('/laundry/loads').send({ itemIds: [id] });
        const locked = await api.patch(`/items/${id}`).send({ color: 'navy' });
        expect(locked.status).toBe(409);
        expect(typeof locked.body.error.message).toBe('string');
        expect((await api.patch(`/items/${id}`).send({ name: 'Renamed' })).status).toBe(200);
      });

      it('returns 401 without a token', async () => {
        expect((await request(app).patch('/items/1').send({ name: 'x' })).status).toBe(401);
      });
    });

    describe('DELETE /items/:id', () => {
      it('deletes the item', async () => {
        const id = await add(api);
        const res = await api.delete(`/items/${id}`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ id });
        expect((await api.get(`/items/${id}`)).status).toBe(404);
        expect((await api.get('/items')).body).toEqual([]);
      });

      it('returns 404 for a missing item and for another user\'s item, which stays', async () => {
        const other = await authedAgent(app);
        const theirs = await add(other);
        expect((await api.delete(`/items/${theirs}`)).status).toBe(404);
        expect((await api.delete('/items/9999')).status).toBe(404);
        expect((await api.delete('/items/abc')).status).toBe(400);
        expect((await other.get(`/items/${theirs}`)).status).toBe(200);
      });

      it('returns 401 without a token', async () => {
        expect((await request(app).delete('/items/1')).status).toBe(401);
      });

      it('takes the item out of outfits, and deletes an outfit that becomes empty', async () => {
        const a = await add(api);
        const b = await add(api, { name: 'Jeans', category: 'Bottoms' });
        const pair = (await api.post('/outfits').send({ name: 'Pair', itemIds: [a, b] })).body.id;
        const solo = (await api.post('/outfits').send({ name: 'Solo', itemIds: [a] })).body.id;
        await api.delete(`/items/${a}`);
        const outfits = (await api.get('/outfits')).body;
        expect(outfits.map((o: { id: number }) => o.id)).toEqual([pair]);
        expect(outfits[0].itemIds ?? outfits[0].items.map((i: { id: number }) => i.id)).toEqual([b]);
        expect(solo).toBeDefined();
      });

      it('takes the item out of wear logs', async () => {
        const a = await add(api);
        const b = await add(api, { name: 'Jeans' });
        await api.post('/wearlog').send({ itemIds: [a, b], wornOn: '2026-11-01' });
        await api.post('/wearlog').send({ itemIds: [a], wornOn: '2026-11-02' });
        await api.delete(`/items/${a}`);
        const logs = (await api.get('/wearlog')).body;
        expect(logs).toHaveLength(1);
        expect(JSON.stringify(logs)).not.toContain(`"itemId":${a}`);
      });

      it('takes the item out of its laundry load, even while washing, and deletes an empty load', async () => {
        const a = await add(api);
        const b = await add(api);
        await dirty(a);
        await dirty(b);
        const shared = (await api.post('/laundry/loads').send({ itemIds: [a, b] })).body.id;
        await api.post(`/laundry/loads/${shared}/advance`); // washing
        await api.delete(`/items/${a}`);
        let loads = (await api.get('/laundry/loads')).body;
        expect(loads).toHaveLength(1);
        expect(loads[0].itemIds).toEqual([b]);
        expect(loads[0].stage).toBe('washing');
        await api.delete(`/items/${b}`);
        loads = (await api.get('/laundry/loads')).body;
        expect(loads).toEqual([]);
      });

      it('removes an item from the ironing queue and from suggested loads', async () => {
        const linen = await add(api, { name: 'Linen shirt', fabric: 'linen' });
        await dirty(linen);
        const load = (await api.post('/laundry/loads').send({ itemIds: [linen] })).body.id;
        for (let i = 0; i < 3; i++) await api.post(`/laundry/loads/${load}/advance`);
        expect((await api.get('/ironing')).body).toHaveLength(1);
        await api.delete(`/items/${linen}`);
        expect((await api.get('/ironing')).body).toEqual([]);

        const other = await add(api);
        await dirty(other);
        expect((await api.get('/laundry/suggested-loads')).body).toHaveLength(1);
        await api.delete(`/items/${other}`);
        expect((await api.get('/laundry/suggested-loads')).body).toEqual([]);
      });
    });
  });
}

suite('in memory', () => createApp());
suite('SQLite', () => {
  const db = new Database(':memory:');
  initRecurringSchema(db);
  return createApp({ db });
});
