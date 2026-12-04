import { NewUser, User, UserChanges } from '../../domain/entities/User';
import { ConflictError } from '../../domain/errors/ConflictError';
import { IUserRepository } from '../interfaces/IUserRepository';

export class InMemoryUserRepository implements IUserRepository {
  private users: User[] = [];
  private nextId = 1;

  async create(newUser: NewUser): Promise<User> {
    const user: User = { ...newUser, avatarUrl: newUser.avatarUrl ?? null, id: this.nextId++ };
    this.users.push(user);
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: number): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async update(id: number, changes: UserChanges): Promise<User | null> {
    const index = this.users.findIndex((user) => user.id === id);
    if (index === -1) return null;
    if (this.users.some((user) => user.id !== id && user.email === changes.email)) {
      throw new ConflictError('Email is already registered');
    }
    const current = this.users[index];
    // A new object, so a user read earlier does not change under the caller.
    this.users[index] = {
      id: current.id,
      name: changes.name ?? current.name,
      email: changes.email ?? current.email,
      passwordHash: changes.passwordHash ?? current.passwordHash,
      // null is a real value here (remove the picture), so only "left out" keeps the old one.
      avatarUrl: changes.avatarUrl === undefined ? current.avatarUrl : changes.avatarUrl,
    };
    return this.users[index];
  }
}