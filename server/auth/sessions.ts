import { createHash, randomBytes } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { PublicUser } from '../../src/shared/account.ts'

const COOKIE_NAME = 'sid'
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

const sha256 = (token: string) => createHash('sha256').update(token).digest('hex')

/** Starts a session for a user and returns the token to put in the cookie. */
export function createSession(db: Database.Database, userId: number, now = Date.now()): string {
  const token = randomBytes(32).toString('base64url')
  db.transaction(() => {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now) // opportunistic cleanup
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
      sha256(token),
      userId,
      now,
      now + SESSION_TTL_MS,
    )
  })()
  return token
}

export function deleteSession(db: Database.Database, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
}

/** Signs a user out everywhere except the session with `keepToken` (if given). */
export function deleteOtherSessions(db: Database.Database, userId: number, keepToken?: string): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?').run(
    userId,
    keepToken ? sha256(keepToken) : null,
  )
}

function sessionUser(db: Database.Database, token: string, now = Date.now()): PublicUser | null {
  const user = db
    .prepare(
      `SELECT u.id, u.username, u.country, u.date_joined AS dateJoined
       FROM sessions AS s
       JOIN users AS u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), now) as PublicUser | undefined
  return user ?? null
}

// ---- cookies ----

export function readSessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0 && part.slice(0, eq).trim() === COOKIE_NAME) return decodeURIComponent(part.slice(eq + 1).trim())
  }
  return undefined
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, // not readable from page scripts
    sameSite: 'lax', // not sent on cross-site POST/PATCH/DELETE, which blocks CSRF
    secure: req.secure, // HTTPS-only when served over HTTPS
    path: '/',
    maxAge: SESSION_TTL_MS,
  })
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' })
}

// ---- middleware ----

/** Reads the session cookie on every request and stores the signed-in user (or null) on res.locals. */
export function loadUser(db: Database.Database): RequestHandler {
  return (req, res, next) => {
    const token = readSessionToken(req)
    res.locals.user = token ? sessionUser(db, token) : null
    next()
  }
}

export function currentUser(res: Response): PublicUser | null {
  return (res.locals.user as PublicUser | null | undefined) ?? null
}

/** Rejects the request with 401 unless someone is signed in. */
export function requireUser(_req: Request, res: Response, next: NextFunction): void {
  if (!currentUser(res)) {
    res.status(401).json({ error: 'You need to sign in first.' })
    return
  }
  next()
}

/** Like currentUser, for handlers behind requireUser. */
export function signedInUser(res: Response): PublicUser {
  const user = currentUser(res)
  if (!user) throw new Error('signedInUser() used on a route without requireUser')
  return user
}
