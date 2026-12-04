import { AttemptLimiter } from '../../../src/services/auth/AttemptLimiter';
import { AuthService } from '../../../src/services/auth/AuthService';
import { PasswordHasher } from '../../../src/services/auth/PasswordHasher';
import { TokenService } from '../../../src/services/auth/TokenService';
import { InMemoryUserRepository } from '../../../src/repositories/implementations/InMemoryUserRepository';
import { ConflictError } from '../../../src/domain/errors/ConflictError';
import {
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../../../src/domain/errors/AppError';
import { FakeClock } from '../../helpers/FakeClock';

// US-A10..US-A13: see and change my own account.
describe('AuthService account', () => {
  let users: InMemoryUserRepository;
  let hasher: PasswordHasher;
  let clock: FakeClock;
  let auth: AuthService;
  let saraId: number;
  let omarId: number;

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    hasher = new PasswordHasher(4);
    clock = new FakeClock(new Date('2026-12-04T10:00:00Z'));
    auth = new AuthService(users, hasher, new TokenService('test-secret'), new AttemptLimiter(clock));
    saraId = (await auth.register('sara@example.com', 'secret123', 'Sara')).id;
    omarId = (await auth.register('omar@example.com', 'secret456')).id;
  });

  const change = (
    changes: { email?: string; newPassword?: string; name?: string; avatarUrl?: string | null },
    currentPassword = 'secret123'
  ) =>
    auth.updateAccount(saraId, { ...changes, currentPassword });

  it('returns the id, email, name and picture link, never the password hash', async () => {
    expect(await auth.getAccount(saraId)).toEqual({ id: saraId, email: 'sara@example.com', name: 'Sara', avatarUrl: null });
  });

  it('treats a token for a user that no longer exists as not signed in', async () => {
    await expect(auth.getAccount(999)).rejects.toThrow(UnauthorizedError);
    await expect(auth.updateAccount(999, { email: 'a@b.co', currentPassword: 'secret123' })).rejects.toThrow(
      UnauthorizedError
    );
  });

  it('changes the email, trimmed and lowercased, and returns the account', async () => {
    expect(await change({ email: '  New@Example.COM ' })).toEqual({
      id: saraId,
      email: 'new@example.com',
      name: 'Sara',
      avatarUrl: null,
    });
    await expect(auth.login('new@example.com', 'secret123')).resolves.toBeDefined();
    await expect(auth.login('sara@example.com', 'secret123')).rejects.toThrow(UnauthorizedError);
  });

  it('changes the password, stored hashed', async () => {
    await change({ newPassword: 'brand-new-pass' });

    const stored = (await users.findById(saraId))!;
    expect(stored.passwordHash).not.toBe('brand-new-pass');
    expect(await hasher.verify('brand-new-pass', stored.passwordHash)).toBe(true);
    await expect(auth.login('sara@example.com', 'secret123')).rejects.toThrow(UnauthorizedError);
  });

  it('keeps the name when it is not being changed', async () => {
    await change({ email: 'new@example.com', newPassword: 'brand-new-pass' });

    expect((await users.findById(saraId))!.name).toBe('Sara');
  });

  it('changes the name (trimmed) and the picture link, and can clear both', async () => {
    expect(await change({ name: '  Sara Ali ', avatarUrl: ' https://x.test/me.png ' })).toMatchObject({
      name: 'Sara Ali',
      avatarUrl: 'https://x.test/me.png',
    });
    expect(await change({ avatarUrl: 'http://x.test/me.png' })).toMatchObject({ avatarUrl: 'http://x.test/me.png' });
    expect(await change({ name: ' ', avatarUrl: '  ' })).toMatchObject({ name: '', avatarUrl: null });
    await change({ avatarUrl: 'https://x.test/me.png' });
    expect(await change({ avatarUrl: null })).toMatchObject({ avatarUrl: null });
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript://x.test/%0aalert(1)',
    'data:image/png;base64,AAAA',
    'file:///etc/passwd',
    'ftp://x.test/a.png',
    '//x.test/a.png',
    'http:x.test/a.png',
    'https://',
    'not a link',
  ])('refuses the picture link "%s"', async (avatarUrl) => {
    const error = await change({ avatarUrl }).catch((e) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toBe('Enter a link that starts with http:// or https://');
    expect((await users.findById(saraId))!.avatarUrl).toBeNull();
  });

  it('allows a picture link of 2048 characters and refuses 2049', async () => {
    const link = (length: number) => 'https://x.test/' + 'a'.repeat(length - 'https://x.test/'.length);

    await expect(change({ avatarUrl: link(2048) })).resolves.toBeDefined();
    await expect(change({ avatarUrl: link(2049) })).rejects.toThrow('The picture link can be at most 2048 characters');
  });

  it('needs the current password for a name or picture change too', async () => {
    await expect(change({ name: 'Mallory' }, 'wrong-pass')).rejects.toThrow(ForbiddenError);
    await expect(change({ avatarUrl: 'https://x.test/a.png' }, 'wrong-pass')).rejects.toThrow(ForbiddenError);
  });

  it('refuses a wrong current password with 403 and changes nothing', async () => {
    const before = { ...(await users.findById(saraId))! };

    const error = await change({ email: 'new@example.com' }, 'not-my-password').catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenError);
    expect(error.message).toBe('Current password is wrong');
    expect(await users.findById(saraId)).toEqual(before);
  });

  it.each([
    ['an invalid email', { email: 'nope' }, 'A valid email is required'],
    ['an empty email', { email: '   ' }, 'A valid email is required'],
    ['a short new password', { newPassword: 'short' }, 'Password must be at least 8 characters'],
    ['an empty new password', { newPassword: '' }, 'Password must be at least 8 characters'],
    ['nothing to change', {}, 'Provide something to change'],
  ])('refuses %s with the registration rules', async (_name, changes, message) => {
    const error = await change(changes).catch((e) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toBe(message);
  });

  it('refuses an email another user has, in any letter case', async () => {
    await expect(change({ email: 'OMAR@example.com' })).rejects.toThrow(ConflictError);
    expect((await users.findById(saraId))!.email).toBe('sara@example.com');
  });

  it('changes only the caller', async () => {
    const before = { ...(await users.findById(omarId))! };

    await change({ email: 'new@example.com', newPassword: 'brand-new-pass' });

    expect(await users.findById(omarId)).toEqual(before);
  });

  it('stops password guessing: after 5 wrong tries even the right password waits', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(change({ email: 'new@example.com' }, 'guess-' + i)).rejects.toThrow(ForbiddenError);
    }

    await expect(change({ email: 'new@example.com' })).rejects.toThrow(TooManyRequestsError);
    // Another user is not blocked.
    await expect(
      auth.updateAccount(omarId, { email: 'omar2@example.com', currentPassword: 'secret456' })
    ).resolves.toBeDefined();

    clock.set(new Date('2026-12-04T10:15:01Z'));
    await expect(change({ email: 'new@example.com' })).resolves.toBeDefined();
  });

  it('counts guesses sent all at once', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => change({ email: 'new@example.com' }, 'guess-' + i))
    );

    const blocked = results.filter((r) => r.status === 'rejected' && r.reason instanceof TooManyRequestsError);
    expect(blocked).toHaveLength(3);
  });

  it('forgets earlier wrong tries after a right password', async () => {
    for (let i = 0; i < 4; i++) await change({ email: 'x@example.com' }, 'guess').catch(() => undefined);
    await change({ email: 'new@example.com' });
    for (let i = 0; i < 4; i++) await change({ email: 'x@example.com' }, 'guess').catch(() => undefined);

    await expect(change({ email: 'newer@example.com' })).resolves.toBeDefined();
  });
});
