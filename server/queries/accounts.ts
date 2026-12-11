import type Database from 'better-sqlite3'
import type { AccountGame, PublicUser } from '../../src/shared/account.ts'
import { HttpError } from '../errors.ts'

const USER_COLUMNS = 'id, username, country, date_joined AS dateJoined'

/** Creates a user. Throws 409 if the username is taken (usernames are case-insensitive). */
export function createUser(
  db: Database.Database,
  user: { username: string; country: string; passwordHash: string },
  now = Date.now(),
): PublicUser {
  try {
    return db
      .prepare(
        `INSERT INTO users (username, country, date_joined, password_hash)
         VALUES (?, ?, ?, ?)
         RETURNING ${USER_COLUMNS}`,
      )
      .get(user.username, user.country, now, user.passwordHash) as PublicUser
  } catch (err) {
    if ((err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new HttpError(409, 'That username is already taken.')
    }
    throw err
  }
}

/** Looks up a user and their password hash for sign-in. */
export function findUserCredentials(
  db: Database.Database,
  username: string,
): { user: PublicUser; passwordHash: string | null } | undefined {
  const row = db
    .prepare(`SELECT ${USER_COLUMNS}, password_hash AS passwordHash FROM users WHERE username = ?`)
    .get(username) as (PublicUser & { passwordHash: string | null }) | undefined
  if (!row) return undefined
  const { passwordHash, ...user } = row
  return { user, passwordHash }
}

export function updateCountry(db: Database.Database, userId: number, country: string): PublicUser {
  const user = db
    .prepare(`UPDATE users SET country = ? WHERE id = ? RETURNING ${USER_COLUMNS}`)
    .get(country, userId) as PublicUser | undefined
  if (!user) throw new HttpError(404, 'Account not found.')
  return user
}

export function getPasswordHash(db: Database.Database, userId: number): string | null {
  const row = db.prepare('SELECT password_hash AS passwordHash FROM users WHERE id = ?').get(userId) as
    | { passwordHash: string | null }
    | undefined
  return row?.passwordHash ?? null
}

export function updatePasswordHash(db: Database.Database, userId: number, passwordHash: string): void {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId)
}

/** Deletes a user. Their game results and sessions go with them (ON DELETE CASCADE). */
export function deleteUser(db: Database.Database, userId: number): boolean {
  return db.prepare('DELETE FROM users WHERE id = ?').run(userId).changes > 0
}

export function listUserGames(db: Database.Database, userId: number): AccountGame[] {
  return db
    .prepare(
      `SELECT id, difficulty, result, duration_ms AS durationMs, ended_at AS endedAt
       FROM game_results
       WHERE user_id = ?
       ORDER BY ended_at DESC, id DESC`,
    )
    .all(userId) as AccountGame[]
}

/** Deletes one game, only if it belongs to this user. Returns false if there was no such game. */
export function deleteUserGame(db: Database.Database, userId: number, gameId: number): boolean {
  return db.prepare('DELETE FROM game_results WHERE id = ? AND user_id = ?').run(gameId, userId).changes > 0
}

/** Deletes all of a user's games. Returns how many were deleted. */
export function deleteAllUserGames(db: Database.Database, userId: number): number {
  return db.prepare('DELETE FROM game_results WHERE user_id = ?').run(userId).changes
}
