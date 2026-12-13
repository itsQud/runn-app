// Limits on password attempts, against guessing: per address + email, and per address overall.
// Kept in memory (one server process); a restart clears it, which is fine for this purpose.

const WINDOW_MS = 15 * 60 * 1000;

interface Bucket {
  count: number;
  resetAt: number;
}

export class AttemptLimiter {
  private buckets = new Map<string, Bucket>();
  private max: number;
  private windowMs: number;
  constructor(max: number, windowMs = WINDOW_MS) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Seconds until this key may try again, or 0 when it still has attempts left. */
  blockedFor(key: string, now = Date.now()): number {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now) return 0;
    return b.count >= this.max ? Math.ceil((b.resetAt - now) / 1000) : 0;
  }

  hit(key: string, now = Date.now()) {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now) this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
    else b.count++;
    if (this.buckets.size > 50_000) this.sweep(now);
  }

  reset(key: string) {
    this.buckets.delete(key);
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}

/** Failed sign-ins for one email from one address: 8 per 15 minutes. */
export const loginFailures = new AttemptLimiter(8);
/** All sign-in and sign-up attempts from one address: 60 per 15 minutes. */
export const authAttempts = new AttemptLimiter(60);
