import Database from 'better-sqlite3';
import { NewUser, User, UserChanges } from '../../domain/entities/User';
import { ConflictError } from '../../domain/errors/ConflictError';
import { IUserRepository } from '../interfaces/IUserRepository';

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
}

function mapUser(row: UserRow): User {
  return { id: row.id, name: row.name, email: row.email, passwordHash: row.password_hash };
}

export class SqliteUserRepository implements IUserRepository {
  constructor(private readonly db: Database.Database) {}

  async create(user: NewUser): Promise<User> {
    const result = this.db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(user.name, user.email, user.passwordHash);

    return { id: Number(result.lastInsertRowid), name: user.name, email: user.email, passwordHash: user.passwordHash };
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
    try {
      // COALESCE keeps the stored value for a field that is not being changed.
      this.db
        .prepare('UPDATE users SET email = COALESCE(?, email), password_hash = COALESCE(?, password_hash) WHERE id = ?')
        .run(changes.email ?? null, changes.passwordHash ?? null, id);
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