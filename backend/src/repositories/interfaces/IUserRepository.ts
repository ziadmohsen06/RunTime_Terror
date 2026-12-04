import { NewUser, User, UserChanges } from '../../domain/entities/User';

// The auth service depends on this interface, never on a concrete class (DIP).
export interface IUserRepository {
  create(user: NewUser): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: number): Promise<User | null>;
  // Null for an unknown id. Throws ConflictError when another user already has the new email.
  update(id: number, changes: UserChanges): Promise<User | null>;
}