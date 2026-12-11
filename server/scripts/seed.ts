// Fills the database with fake users and game results for development.
// Usage: npm run db:seed   (REPLACES all existing users and game results)
//
// The data is fixed, not random, so query results are predictable. Edge cases included on purpose:
//   - newbie_nate has joined but has no games (User 1 — 0..* GameResult).
//   - "ali" partially matches both alice_k and Alicia; usernames are case-insensitive.
//   - alice_k and BobTheBuilder tie on a 7.350s beginner win (tests the ORDER BY tiebreaker).
//   - alice_k's intermediate win and Alicia's intermediate loss have the same duration.
//   - Games at exactly 2026-11-01T00:00:00Z and 2026-10-30T23:59:59Z (date-boundary checks).
//   - Very short (0.845s) and very long (598s) games; two users from the US.
//
// Every seeded user's password is SEED_PASSWORD below.

import { hashPassword } from '../auth/passwords.ts'
import { DB_PATH, openDatabase } from '../db.ts'

const SEED_PASSWORD = 'password123'

interface SeedUser {
  username: string
  country: string
  joined: string
}

type Seed = [username: string, difficulty: string, result: 'win' | 'loss', durationMs: number, endedAt: string]

const USERS: SeedUser[] = [
  { username: 'alice_k', country: 'US', joined: '2026-09-02T15:00:00Z' },
  { username: 'BobTheBuilder', country: 'CA', joined: '2026-09-05T18:30:00Z' },
  { username: 'chen_wei', country: 'CN', joined: '2026-09-10T03:12:00Z' },
  { username: 'priya', country: 'IN', joined: '2026-09-14T09:45:00Z' },
  { username: 'lukas_m', country: 'DE', joined: '2026-09-20T20:00:00Z' },
  { username: 'sofia', country: 'BR', joined: '2026-10-01T12:00:00Z' },
  { username: 'Alicia', country: 'GB', joined: '2026-10-03T08:20:00Z' },
  { username: 'yuki', country: 'JP', joined: '2026-10-12T01:00:00Z' },
  { username: 'newbie_nate', country: 'US', joined: '2026-11-07T17:00:00Z' },
]

const GAMES: Seed[] = [
  ['alice_k', 'beginner', 'win', 8421, '2026-10-02T14:05:12Z'],
  ['alice_k', 'beginner', 'win', 7350, '2026-10-15T20:41:03Z'],
  ['alice_k', 'intermediate', 'win', 61234, '2026-10-20T01:15:00Z'],
  ['alice_k', 'expert', 'loss', 45120, '2026-10-28T18:30:44Z'],
  ['alice_k', 'beginner', 'loss', 1210, '2026-11-01T00:00:00Z'],

  ['BobTheBuilder', 'beginner', 'win', 12890, '2026-10-03T16:22:10Z'],
  ['BobTheBuilder', 'beginner', 'win', 7350, '2026-10-09T12:00:00Z'],
  ['BobTheBuilder', 'intermediate', 'loss', 23500, '2026-10-18T22:47:31Z'],
  ['BobTheBuilder', 'intermediate', 'win', 98765, '2026-11-04T03:12:09Z'],

  ['chen_wei', 'expert', 'win', 152340, '2026-10-05T09:14:55Z'],
  ['chen_wei', 'intermediate', 'win', 39870, '2026-10-11T07:45:00Z'],
  ['chen_wei', 'expert', 'win', 138902, '2026-10-21T11:02:37Z'],
  ['chen_wei', 'beginner', 'win', 4987, '2026-10-30T23:59:59Z'],
  ['chen_wei', 'expert', 'loss', 210450, '2026-11-06T13:20:18Z'],

  ['priya', 'beginner', 'loss', 845, '2026-10-04T05:30:00Z'],
  ['priya', 'beginner', 'win', 15002, '2026-10-04T05:33:40Z'],
  ['priya', 'intermediate', 'win', 72310, '2026-10-25T15:15:15Z'],
  ['priya', 'expert', 'loss', 312000, '2026-11-08T10:10:10Z'],

  ['lukas_m', 'intermediate', 'win', 55555, '2026-10-07T19:00:00Z'],
  ['lukas_m', 'intermediate', 'loss', 4100, '2026-10-07T19:02:30Z'],
  ['lukas_m', 'expert', 'win', 245678, '2026-10-31T21:45:12Z'],

  ['sofia', 'beginner', 'win', 21340, '2026-10-12T02:18:44Z'],
  ['sofia', 'beginner', 'loss', 3333, '2026-10-22T17:05:05Z'],
  ['sofia', 'intermediate', 'win', 120400, '2026-11-02T20:20:20Z'],

  ['Alicia', 'beginner', 'win', 9876, '2026-10-06T10:10:10Z'],
  ['Alicia', 'intermediate', 'loss', 61234, '2026-10-26T12:00:00Z'],
  ['Alicia', 'expert', 'loss', 598000, '2026-11-03T22:22:22Z'],

  ['yuki', 'expert', 'win', 129875, '2026-10-14T13:13:13Z'],
  ['yuki', 'intermediate', 'win', 35420, '2026-10-19T08:08:08Z'],
  ['yuki', 'beginner', 'win', 5120, '2026-11-05T06:45:30Z'],
]

// Hash up front: scrypt is async, and a better-sqlite3 transaction must be synchronous.
const passwordHashes = await Promise.all(USERS.map(() => hashPassword(SEED_PASSWORD)))

const db = openDatabase()

const insertUser = db.prepare('INSERT INTO users (username, country, date_joined, password_hash) VALUES (?, ?, ?, ?)')
const insertGame = db.prepare(
  'INSERT INTO game_results (user_id, duration_ms, result, ended_at, difficulty) VALUES (?, ?, ?, ?, ?)',
)

db.transaction(() => {
  db.exec('DELETE FROM sessions; DELETE FROM game_results; DELETE FROM users;')

  const ids = new Map<string, number>()
  for (const [i, u] of USERS.entries()) {
    const { lastInsertRowid } = insertUser.run(u.username, u.country, Date.parse(u.joined), passwordHashes[i])
    ids.set(u.username, Number(lastInsertRowid))
  }

  for (const [username, difficulty, result, durationMs, endedAt] of GAMES) {
    const userId = ids.get(username)
    if (userId === undefined) throw new Error(`Seed game references unknown user: ${username}`)
    const user = USERS.find((u) => u.username === username)!
    if (Date.parse(endedAt) < Date.parse(user.joined)) {
      throw new Error(`Seed game for ${username} at ${endedAt} is before they joined`)
    }
    insertGame.run(userId, durationMs, result, Date.parse(endedAt), difficulty)
  }
})()

const counts = db
  .prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM game_results) AS games`,
  )
  .get() as { users: number; games: number }

console.log(`Seeded ${counts.users} users and ${counts.games} game results into ${DB_PATH}`)
console.log(`Every seeded user's password is "${SEED_PASSWORD}"`)
db.close()
