import Database from 'better-sqlite3';
import request from 'supertest';
import { createApp } from '../../src/app';
import { initRecurringSchema } from '../../src/repositories/implementations/sqlite/recurringSchema';
import { registerAndLogin, TestUser } from '../helpers/auth';

// US-A10..US-A13: GET and PATCH /auth/me. The helper registers with the password "password123".
const PASSWORD = 'password123';

const apps = {
  'in memory': () => createApp(),
  SQLite: () => {
    const db = new Database(':memory:');
    initRecurringSchema(db);
    return createApp({ db });
  },
};

describe.each(Object.entries(apps))('Account API (E2E, %s)', (_storage, makeApp) => {
  let app: ReturnType<typeof createApp>;
  let sara: TestUser;
  let omar: TestUser;

  beforeEach(async () => {
    app = makeApp();
    sara = await registerAndLogin(app, 'sara@example.com');
    omar = await registerAndLogin(app, 'omar@example.com');
  });

  const me = (user: TestUser) => request(app).get('/auth/me').set('Authorization', `Bearer ${user.token}`);
  const patch = (user: TestUser, body: object) =>
    request(app).patch('/auth/me').set('Authorization', `Bearer ${user.token}`).send(body);
  const login = (email: string, password: string) => request(app).post('/auth/login').send({ email, password });

  it('needs a valid token for both routes', async () => {
    expect((await request(app).get('/auth/me')).status).toBe(401);
    expect((await request(app).patch('/auth/me').send({ currentPassword: PASSWORD })).status).toBe(401);
    expect((await request(app).get('/auth/me').set('Authorization', 'Bearer nope')).status).toBe(401);
  });

  const account = (user: TestUser, changes: object = {}) => ({
    id: user.id,
    email: user.email,
    name: '',
    avatarUrl: null,
    ...changes,
  });

  it('GET returns exactly id, email, name and picture link', async () => {
    const res = await me(sara);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(account(sara));
  });

  it('PATCH sets and clears the name and the picture link', async () => {
    const set = await patch(sara, { name: 'Sara', avatarUrl: 'https://x.test/me.png', currentPassword: PASSWORD });
    expect(set.status).toBe(200);
    expect(set.body).toEqual(account(sara, { name: 'Sara', avatarUrl: 'https://x.test/me.png' }));
    expect((await me(sara)).body).toEqual(set.body);

    const cleared = await patch(sara, { avatarUrl: '', currentPassword: PASSWORD });
    expect(cleared.body).toEqual(account(sara, { name: 'Sara' }));
    await patch(sara, { avatarUrl: 'http://x.test/me.png', currentPassword: PASSWORD });
    expect((await patch(sara, { avatarUrl: null, currentPassword: PASSWORD })).body.avatarUrl).toBeNull();
  });

  it('PATCH changes the email; the same token still works and the new email logs in', async () => {
    const res = await patch(sara, { email: 'new@example.com', currentPassword: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(account(sara, { email: 'new@example.com' }));
    expect((await me(sara)).body.email).toBe('new@example.com');
    expect((await login('new@example.com', PASSWORD)).status).toBe(200);
    expect((await login('sara@example.com', PASSWORD)).status).toBe(401);
  });

  it('PATCH changes the password', async () => {
    const res = await patch(sara, { newPassword: 'brand-new-pass', currentPassword: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(account(sara));
    expect((await login('sara@example.com', 'brand-new-pass')).status).toBe(200);
    expect((await login('sara@example.com', PASSWORD)).status).toBe(401);
  });

  it('answers 403 with a plain message for a wrong current password', async () => {
    const res = await patch(sara, { email: 'new@example.com', currentPassword: 'wrong-pass' });

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Current password is wrong');
    expect((await me(sara)).body.email).toBe('sara@example.com');
  });

  it.each([
    ['no current password', { email: 'new@example.com' }],
    ['a current password that is not text', { email: 'new@example.com', currentPassword: 12345678 }],
    ['an invalid email', { email: 'nope', currentPassword: PASSWORD }],
    ['an email that is not text', { email: 5, currentPassword: PASSWORD }],
    ['a weak new password', { newPassword: 'short', currentPassword: PASSWORD }],
    ['a new password that is not text', { newPassword: 12345678, currentPassword: PASSWORD }],
    ['nothing to change', { currentPassword: PASSWORD }],
    ['a javascript: picture link', { avatarUrl: 'javascript:alert(1)', currentPassword: PASSWORD }],
    ['a data: picture link', { avatarUrl: 'data:image/png;base64,AAAA', currentPassword: PASSWORD }],
    ['a file: picture link', { avatarUrl: 'file:///c:/a.png', currentPassword: PASSWORD }],
    ['a picture link that is too long', { avatarUrl: 'https://x.test/' + 'a'.repeat(2048), currentPassword: PASSWORD }],
    ['a picture link that is not text', { avatarUrl: 5, currentPassword: PASSWORD }],
    ['a name that is not text', { name: null, currentPassword: PASSWORD }],
  ])('answers 400 for %s', async (_name, body) => {
    const res = await patch(sara, body);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toEqual(expect.any(String));
  });

  it('answers 409 for another user\'s email', async () => {
    const res = await patch(sara, { email: 'Omar@example.com', currentPassword: PASSWORD });

    expect(res.status).toBe(409);
    expect((await me(sara)).body.email).toBe('sara@example.com');
  });

  it('never lets one user change another, whatever the body says', async () => {
    const res = await patch(omar, {
      id: sara.id,
      userId: sara.id,
      email: 'taken-over@example.com',
      name: 'Intruder',
      avatarUrl: 'https://x.test/intruder.png',
      newPassword: 'omar-new-pass',
      currentPassword: PASSWORD,
    });

    expect(res.body).toEqual(
      account(omar, { email: 'taken-over@example.com', name: 'Intruder', avatarUrl: 'https://x.test/intruder.png' })
    );
    expect((await me(sara)).body).toEqual(account(sara));
    expect((await login('sara@example.com', PASSWORD)).status).toBe(200);
    expect((await login('sara@example.com', 'omar-new-pass')).status).toBe(401);
  });

  it('answers 429 after 5 wrong current passwords', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await patch(sara, { email: 'n@example.com', currentPassword: 'wrong-pass' })).status).toBe(403);
    }

    const res = await patch(sara, { email: 'n@example.com', currentPassword: PASSWORD });

    expect(res.status).toBe(429);
    expect(res.body.error.message).toEqual(expect.any(String));
  });
});
