import request from 'supertest';
import { createApp } from '../../src/app';
import { AuthedAgent, authedAgent } from '../helpers/auth';
import { FakeClock } from '../helpers/FakeClock';

// Error handling for the wear log routes: 401 without a login, 400 for a bad date,
// 404 for a missing item or outfit, and privacy between users.
// Story IDs (US-W1 ...) are listed in docs/traceability-wearlog.md.
describe('Wear Log API errors (E2E)', () => {
  // US-W9: As a user, I want to be sent to the login page when my session has expired.
  describe('401', () => {
    const routes: [string, string][] = [
      ['post', '/wearlog'],
      ['get', '/wearlog'],
      ['get', '/wearlog/stats'],
    ];

    it.each(routes)('%s %s without a token is rejected', async (method, url) => {
      const res = await (request(createApp()) as any)[method](url);
      expect(res.status).toBe(401);
      expect(typeof res.body.error.message).toBe('string');
    });

    it('a tampered token is rejected', async () => {
      const res = await request(createApp()).get('/wearlog/stats').set('Authorization', 'Bearer not.a.token');
      expect(res.status).toBe(401);
    });
  });

  describe('logged in', () => {
    let app: ReturnType<typeof createApp>;
    let api: AuthedAgent;
    let shirtId: number;

    beforeEach(async () => {
      app = createApp({ clock: new FakeClock(new Date('2026-11-26T12:00:00.000Z')) });
      api = await authedAgent(app);
      const shirt = await api
        .post('/items')
        .send({ name: 'Shirt', category: 'shirt', color: 'white', season: 'All Season', fabric: 'cotton' });
      shirtId = shirt.body.id;
    });

    // US-W3: As a user, I want a wrong date to be refused with a clear message.
    it.each(['2026-13-45', '2026-02-30', '26/11/2026', 'yesterday'])(
      'answers 400 for the invalid date %s and saves nothing',
      async (wornOn) => {
        const res = await api.post('/wearlog').send({ itemIds: [shirtId], wornOn });

        expect(res.status).toBe(400);
        expect(res.body.error.message).toBe('Date must be a real date written as YYYY-MM-DD');
        expect((await api.get('/wearlog')).body).toEqual([]);
      }
    );

    it('answers 400 for a date in the future and saves nothing', async () => {
      const res = await api.post('/wearlog').send({ itemIds: [shirtId], wornOn: '2026-11-27' });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('You cannot log a wear in the future');
      expect((await api.get('/wearlog')).body).toEqual([]);
    });

    // US-W9: an item or outfit that does not exist gets a 404 with a message.
    it('answers 404 for an item that does not exist and saves nothing', async () => {
      const res = await api.post('/wearlog').send({ itemIds: [shirtId, 999] });

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe('Item 999 not found');
      expect((await api.get('/wearlog')).body).toEqual([]);
    });

    it('answers 404 for an outfit that does not exist', async () => {
      const res = await api.post('/wearlog').send({ outfitId: 999 });

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe('Outfit 999 not found');
    });
  });

  // US-W10: As a user, I want to see and log only my own clothes so that my stats are mine.
  describe("another user's data", () => {
    let app: ReturnType<typeof createApp>;
    let owner: AuthedAgent;
    let other: AuthedAgent;
    let itemId: number;

    beforeEach(async () => {
      app = createApp();
      owner = await authedAgent(app);
      other = await authedAgent(app);
      const item = await owner
        .post('/items')
        .send({ name: 'Coat', category: 'blazer', color: 'navy', season: 'Winter', fabric: 'wool' });
      itemId = item.body.id;
      await owner.post('/wearlog').send({ itemIds: [itemId] });
    });

    it('they see none of my wear logs', async () => {
      expect((await other.get('/wearlog')).body).toEqual([]);
    });

    it('my items and wears are not in their stats', async () => {
      const stats = (await other.get('/wearlog/stats')).body;

      expect(stats.mostWorn).toEqual([]);
      expect(stats.leastWorn).toEqual([]);
      expect(stats.weeklySummary.totalWears).toBe(0);
    });

    it('they cannot log my item (403) and nothing is saved for them', async () => {
      const res = await other.post('/wearlog').send({ itemIds: [itemId] });

      expect(res.status).toBe(403);
      expect((await other.get('/wearlog')).body).toEqual([]);
    });
  });
});
