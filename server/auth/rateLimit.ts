import type { Response } from 'express'

/**
 * Fixed-window counter per key (e.g. a username or an IP address).
 * In memory, so limits reset when the server restarts; fine for a single server process.
 */
export class RateLimiter {
  private readonly limit: number
  private readonly windowMs: number
  private readonly entries = new Map<string, { count: number; resetAt: number }>()

  constructor(limit: number, windowMs: number) {
    this.limit = limit
    this.windowMs = windowMs
  }

  /** Milliseconds until `key` may try again, or 0 if it isn't blocked. */
  retryAfter(key: string, now = Date.now()): number {
    const entry = this.entries.get(key)
    if (!entry || entry.resetAt <= now) return 0
    return entry.count >= this.limit ? entry.resetAt - now : 0
  }

  /** Counts one attempt against `key`. */
  record(key: string, now = Date.now()): void {
    const entry = this.entries.get(key)
    if (!entry || entry.resetAt <= now) this.entries.set(key, { count: 1, resetAt: now + this.windowMs })
    else entry.count++
    if (this.entries.size > 10_000) this.prune(now)
  }

  /**
   * Counts an attempt *before* its outcome is known, so requests sent in parallel can't all pass
   * the check while earlier ones are still being verified. Returns the milliseconds to wait
   * (counting nothing) if `key` is already blocked, otherwise 0.
   */
  tryAcquire(key: string, now = Date.now()): number {
    const wait = this.retryAfter(key, now)
    if (wait > 0) return wait
    this.record(key, now)
    return 0
  }

  /** Takes back one attempt counted by tryAcquire that shouldn't count (e.g. the password was right). */
  release(key: string, now = Date.now()): void {
    const entry = this.entries.get(key)
    if (entry && entry.resetAt > now && entry.count > 0) entry.count--
  }

  reset(key: string): void {
    this.entries.delete(key)
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(key)
  }
}

const MINUTE = 60 * 1000

/** Wrong passwords per account (sign-in, change password, delete account): 5 per 15 minutes. */
export const failedPasswordsByUser = new RateLimiter(5, 15 * MINUTE)
/** Wrong sign-in passwords per IP, across all accounts: 20 per 15 minutes. */
export const failedLoginsByIp = new RateLimiter(20, 15 * MINUTE)
/** Accounts created per IP: 10 per hour. */
export const registrationsByIp = new RateLimiter(10, 60 * MINUTE)

/** Limiter key for an account. Usernames are case-insensitive. */
export const userKey = (username: string) => username.toLowerCase()

export function sendTooManyRequests(res: Response, retryAfterMs: number, what: string): void {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / MINUTE))
  res.setHeader('Retry-After', String(Math.ceil(retryAfterMs / 1000)))
  res.status(429).json({ error: `Too many ${what}. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` })
}
