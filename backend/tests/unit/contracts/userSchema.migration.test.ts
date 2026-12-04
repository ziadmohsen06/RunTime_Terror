import Database from 'better-sqlite3';
import { SqliteUserRepository } from '../../../src/repositories/implementations/SqliteUserRepository';
import { initUserSchema } from '../../../src/repositories/implementations/sqlite/userSchema';

// A database file made by an earlier version has no avatar_url column (the oldest has no name
// either). Starting the new version must add them and keep every account.
describe.each([
  ['without avatar_url', "name TEXT NOT NULL DEFAULT '',", "'Sara',", 'name,', 'Sara'],
  ['without name and avatar_url', '', '', '', ''],
])('users table %s', (_title, nameColumn, nameValue, nameInsert, expectedName) => {
  it('gains the columns, keeps the accounts, and can be opened again', async () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, ${nameColumn}
      email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL)`);
    db.exec(`INSERT INTO users (${nameInsert} email, password_hash) VALUES (${nameValue} 'sara@example.com', 'hash-1')`);

    initUserSchema(db);
    initUserSchema(db);

    const users = new SqliteUserRepository(db);
    expect(await users.findByEmail('sara@example.com')).toEqual({
      id: 1,
      name: expectedName,
      email: 'sara@example.com',
      passwordHash: 'hash-1',
      avatarUrl: null,
    });
    expect((await users.update(1, { avatarUrl: 'https://x.test/me.png' }))!.avatarUrl).toBe('https://x.test/me.png');
  });
});
