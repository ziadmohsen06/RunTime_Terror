import { Clock, SystemClock } from '../../domain/Clock';
import { TooManyRequestsError } from '../../domain/errors/AppError';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

// Slows down password guessing: at most 5 wrong tries per key in 15 minutes. Kept in memory, so a
// server restart forgets the count.
export class AttemptLimiter {
  private readonly attempts = new Map<number, number[]>();

  constructor(private readonly clock: Clock = new SystemClock()) {}

  // Counted BEFORE the password is checked, so guesses sent at the same time are all counted.
  take(key: number): void {
    const now = this.clock.now().getTime();
    const recent = (this.attempts.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
    if (recent.length >= MAX_ATTEMPTS) {
      throw new TooManyRequestsError('Too many wrong passwords. Please wait 15 minutes and try again');
    }
    this.attempts.set(key, [...recent, now]);
  }

  clear(key: number): void {
    this.attempts.delete(key);
  }
}
