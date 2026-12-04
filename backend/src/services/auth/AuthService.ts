import { Account, PublicUser, User } from '../../domain/entities/User';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../domain/errors/AppError';
import { ConflictError } from '../../domain/errors/ConflictError';
import { IUserRepository } from '../../repositories/interfaces/IUserRepository';
import { AttemptLimiter } from './AttemptLimiter';
import { PasswordHasher } from './PasswordHasher';
import { TokenService } from './TokenService';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface LoginResult {
  token: string;
  user: PublicUser;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// The same rules for a new account and for a changed one.
function requireValidEmail(normalized: string): void {
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new ValidationError('A valid email is required');
  }
}

function requireStrongPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

const MAX_AVATAR_URL_LENGTH = 2048;

// '' or null removes the picture. Anything else must be a full http or https address, so a
// javascript:, data: or file: link can never be stored.
function normalizeAvatarUrl(value: string | null): string | null {
  const link = (value ?? '').trim();
  if (!link) return null;
  if (link.length > MAX_AVATAR_URL_LENGTH) {
    throw new ValidationError(`The picture link can be at most ${MAX_AVATAR_URL_LENGTH} characters`);
  }
  if (!/^https?:\/\//i.test(link) || !URL.canParse(link)) {
    throw new ValidationError('Enter a link that starts with http:// or https://');
  }
  return link;
}

export interface AccountChanges {
  currentPassword: string;
  email?: string;
  newPassword?: string;
  name?: string;
  avatarUrl?: string | null;
}

function toAccount({ id, email, name, avatarUrl }: User): Account {
  return { id, email, name, avatarUrl };
}

function toPublicUser({ id, name, email }: User): PublicUser {
  return { id, name, email };
}

export class AuthService {
  constructor(
    private readonly users: IUserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly limiter: AttemptLimiter = new AttemptLimiter()
  ) {}

  async register(email: string, password: string, name = ''): Promise<PublicUser> {
    const normalized = normalizeEmail(email);
    requireValidEmail(normalized);
    requireStrongPassword(password);
    if (await this.users.findByEmail(normalized)) {
      throw new ConflictError('Email is already registered');
    }

    const passwordHash = await this.hasher.hash(password);
    const user = await this.users.create({ name: name.trim(), email: normalized, passwordHash });
    return toPublicUser(user);
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const user = await this.users.findByEmail(normalizeEmail(email));
    const passwordMatches = user !== null && (await this.hasher.verify(password, user.passwordHash));

    // One message for both cases, so attackers cannot tell which emails have accounts.
    if (!user || !passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }
    return { token: this.tokens.sign(user.id), user: toPublicUser(user) };
  }

  async getAccount(userId: number): Promise<Account> {
    return toAccount(await this.requireUser(userId));
  }

  // userId comes from the token, never from the request body, so people can only change themselves.
  // The token carries only the user id, so it stays valid when the email changes.
  async updateAccount(userId: number, changes: AccountChanges): Promise<Account> {
    const { currentPassword, newPassword } = changes;
    const email = changes.email === undefined ? undefined : normalizeEmail(changes.email);
    const name = changes.name?.trim(); // the same trimming as registration
    if ([email, newPassword, name, changes.avatarUrl].every((value) => value === undefined)) {
      throw new ValidationError('Provide something to change');
    }
    if (email !== undefined) requireValidEmail(email);
    if (newPassword !== undefined) requireStrongPassword(newPassword);
    const avatarUrl = changes.avatarUrl === undefined ? undefined : normalizeAvatarUrl(changes.avatarUrl);

    // Every change needs the current password, including name and picture.
    const user = await this.requireUser(userId);
    this.limiter.take(userId);
    // 403, not 401: the caller is signed in, and the page treats a 401 as an expired session.
    if (!(await this.hasher.verify(currentPassword, user.passwordHash))) {
      throw new ForbiddenError('Current password is wrong');
    }
    this.limiter.clear(userId);

    // Checked only after the password, and again by the repository when it writes.
    if (email !== undefined) {
      const owner = await this.users.findByEmail(email);
      if (owner && owner.id !== userId) {
        throw new ConflictError('Email is already registered');
      }
    }
    const passwordHash = newPassword === undefined ? undefined : await this.hasher.hash(newPassword);
    const updated = await this.users.update(userId, { email, passwordHash, name, avatarUrl });
    if (!updated) throw new UnauthorizedError('Authentication required');
    return toAccount(updated);
  }

  // A valid token for an account that is gone counts as not signed in.
  private async requireUser(userId: number): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError('Authentication required');
    return user;
  }
}