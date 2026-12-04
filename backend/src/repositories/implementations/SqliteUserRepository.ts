import Database from 'better-sqlite3';
import { NewUser, User, UserChanges } from '../../domain/entities/User';
import { ConflictError } from '../../domain/errors/ConflictError';
import { IUserRepository } from '../interfaces/IUserRepository';

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  avatar_url: string | null;
}

// The only columns an update may write. Names come from here, never from a request.
const COLUMNS: Record<keyof UserChanges, string> = {
  name: 'name',
  email: 'email',
  passwordHash: 'password_hash',
  avatarUrl: 'avatar_url',
};

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    avatarUrl: row.avatar_url || null,
  };
}

export class SqliteUserRepository implements IUserRepository {
  constructor(private readonly db: Database.Database) {}

  async create(user: NewUser): Promise<User> {
    const result = this.db
      .prepare('INSERT INTO users (name, email, password_hash, avatar_url) VALUES (?, ?, ?, ?)')
      .run(user.name, user.email, user.passwordHash, user.avatarUrl ?? null);

    return { ...user, avatarUrl: user.avatarUrl ?? null, id: Number(result.lastInsertRowid) };
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  async findById(id: number): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  async update(id: number, changes: UserChanges): Promise<User | null> {
    const fields = (Object.keys(COLUMNS) as (keyof UserChanges)[]).filter((field) => changes[field] !== undefined);
    if (fields.length === 0) return this.findById(id);
    try {
      const assignments = fields.map((field) => `${COLUMNS[field]} = ?`).join(', ');
      this.db.prepare(`UPDATE users SET ${assignments} WHERE id = ?`).run(...fields.map((field) => changes[field]), id);
    } catch (error) {
      // The UNIQUE column is the last guard when two people ask for one email at the same time.
      if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw new ConflictError('Email is already registered');
      }
      throw error;
    }
    return this.findById(id);
  }
}