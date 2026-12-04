import { ConflictError } from '../../../src/domain/errors/ConflictError';
import { IUserRepository } from '../../../src/repositories/interfaces/IUserRepository';

// Every user repository must pass these same tests, so either can be used (LSP).
export function describeUserRepositoryContract(
  name: string,
  createRepository: () => IUserRepository
) {
  describe(`${name} contract`, () => {
    let repository: IUserRepository;

    beforeEach(() => {
      repository = createRepository();
    });

    it('stores a user and gives it an id', async () => {
      const user = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });

      expect(user.id).toBeGreaterThan(0);
      expect(user).toEqual({ id: user.id, name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });
    });

    it('gives different users different ids', async () => {
      const a = await repository.create({ name: 'Sara', email: 'a@example.com', passwordHash: 'h' });
      const b = await repository.create({ name: 'Sara', email: 'b@example.com', passwordHash: 'h' });

      expect(a.id).not.toBe(b.id);
    });

    it('finds a user by email', async () => {
      const saved = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });

      expect(await repository.findByEmail('sara@example.com')).toEqual(saved);
    });

    it('finds a user by id', async () => {
      const saved = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });

      expect(await repository.findById(saved.id)).toEqual(saved);
    });

    it('changes only the fields it is given, for that user only', async () => {
      const sara = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });
      const omar = await repository.create({ name: 'Omar', email: 'omar@example.com', passwordHash: 'hash-2' });

      const renamed = await repository.update(sara.id, { email: 'new@example.com' });
      expect(renamed).toEqual({ ...sara, email: 'new@example.com' });

      const rehashed = await repository.update(sara.id, { passwordHash: 'hash-3' });
      expect(rehashed).toEqual({ ...sara, email: 'new@example.com', passwordHash: 'hash-3' });

      expect(await repository.findById(sara.id)).toEqual(rehashed);
      expect(await repository.findByEmail('new@example.com')).toEqual(rehashed);
      expect(await repository.findByEmail('sara@example.com')).toBeNull();
      expect(await repository.findById(omar.id)).toEqual(omar);
    });

    it('refuses an email another user already has, and changes nothing', async () => {
      const sara = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });
      await repository.create({ name: 'Omar', email: 'omar@example.com', passwordHash: 'hash-2' });

      await expect(repository.update(sara.id, { email: 'omar@example.com', passwordHash: 'x' })).rejects.toThrow(
        ConflictError
      );
      expect(await repository.findById(sara.id)).toEqual(sara);
    });

    it('allows a user to keep their own email', async () => {
      const sara = await repository.create({ name: 'Sara', email: 'sara@example.com', passwordHash: 'hash-1' });

      expect(await repository.update(sara.id, { email: 'sara@example.com' })).toEqual(sara);
    });

    it('returns null when updating an unknown id', async () => {
      expect(await repository.update(999, { email: 'x@example.com' })).toBeNull();
    });

    it('returns null for an unknown email or id', async () => {
      expect(await repository.findByEmail('nobody@example.com')).toBeNull();
      expect(await repository.findById(999)).toBeNull();
    });
  });
}