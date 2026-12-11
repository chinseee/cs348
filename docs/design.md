# Database Design

> **Status: implemented** as migrations in `server/migrations/` (applied automatically by
> `server/db.ts`; `PRAGMA user_version` records the last one applied). Fake data: `npm run db:seed`
> (every seeded user's password is `password123`).

| Migration             | Adds                                               |
| --------------------- | -------------------------------------------------- |
| `001_initial.sql`     | `users`, `game_results`, and their indexes         |
| `002_accounts.sql`    | `users.password_hash`, `sessions`                  |

## Entities

### User

A player with an account. Users sign in to submit games and manage their account.

| Attribute     | Description                              | Constraints                                   |
| ------------- | ---------------------------------------- | --------------------------------------------- |
| id            | Surrogate key                            | Primary key                                   |
| username      | Display / login name                     | Required, unique (case-insensitive), 3–20 chars |
| country       | Country the player represents            | Required, ISO 3166-1 alpha-2 (e.g. `US`)      |
| date_joined   | When the account was created             | Required, set by the server                   |
| password_hash | scrypt hash of the password              | Nullable (only for users created before migration 2) |

### GameResult

One finished game (win or loss) played by a user.

| Attribute   | Description                                   | Constraints                                  |
| ----------- | --------------------------------------------- | -------------------------------------------- |
| id          | Surrogate key                                 | Primary key                                  |
| user_id     | The user who played the game                  | Required, foreign key → `users.id`           |
| duration_ms | Time from first click to game end             | Required, ≥ 0                                |
| result      | Outcome                                       | Required, `'win'` or `'loss'`                |
| ended_at    | When the game ended                           | Required                                     |
| difficulty  | Board preset                                  | Required, `'beginner'`, `'intermediate'`, or `'expert'` |

### Session

One signed-in browser. The `sid` cookie holds a random token; only its SHA-256 is stored, so a
copy of the database can't be used to take over a session.

| Attribute  | Description                    | Constraints                        |
| ---------- | ------------------------------ | ---------------------------------- |
| token_hash | SHA-256 of the cookie token    | Primary key                        |
| user_id    | Signed-in user                 | Required, foreign key → `users.id` |
| created_at | When the user signed in        | Required                           |
| expires_at | 30 days after `created_at`     | Required                           |

## Relationships

**User 1 —— 0..\* GameResult**

- A user can have zero or more game results.
- Every game result must belong to exactly one user (`user_id NOT NULL` + foreign key).

**User 1 —— 0..\* Session**

- A user can be signed in on several browsers at once, or none.
- Every session belongs to exactly one user.

```mermaid
erDiagram
    USER ||--o{ GAME_RESULT : plays
    USER ||--o{ SESSION : "signed in as"
    USER {
        INTEGER id PK
        TEXT    username UK
        TEXT    country
        INTEGER date_joined
        TEXT    password_hash
    }
    GAME_RESULT {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER duration_ms
        TEXT    result
        INTEGER ended_at
        TEXT    difficulty
    }
    SESSION {
        TEXT    token_hash PK
        INTEGER user_id FK
        INTEGER created_at
        INTEGER expires_at
    }
```

## Schema (SQLite)

The combined result of both migrations:

```sql
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE
                        CHECK (length(username) BETWEEN 3 AND 20),
  country       TEXT    NOT NULL
                        CHECK (length(country) = 2 AND country = upper(country)),
  date_joined   INTEGER NOT NULL,             -- Unix epoch milliseconds (UTC)
  password_hash TEXT                          -- migration 2: scrypt$N$r$p$<salt>$<hash>
) STRICT;

CREATE TABLE game_results (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  result      TEXT    NOT NULL CHECK (result IN ('win', 'loss')),
  ended_at    INTEGER NOT NULL,               -- Unix epoch milliseconds (UTC)
  difficulty  TEXT    NOT NULL CHECK (difficulty IN ('beginner', 'intermediate', 'expert'))
) STRICT;

-- Leaderboard: fastest wins per difficulty.
CREATE INDEX idx_game_results_leaderboard
  ON game_results (difficulty, result, duration_ms);

-- A user's history, newest first (also used by the Account tab).
CREATE INDEX idx_game_results_user
  ON game_results (user_id, ended_at DESC);

-- Migration 2
CREATE TABLE sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,                -- Unix epoch milliseconds (UTC)
  expires_at INTEGER NOT NULL                 -- Unix epoch milliseconds (UTC)
) STRICT;

-- Find or delete all of a user's sessions (e.g. after a password change).
CREATE INDEX idx_sessions_user ON sessions (user_id);
```

## Design decisions

- **Surrogate integer keys.** `game_results` references `users.id`, not `username`, so a username
  could later be changed without rewriting every result. `INTEGER PRIMARY KEY` is SQLite's rowid,
  so ids are assigned automatically when omitted from an `INSERT`.
- **Case-insensitive usernames.** `COLLATE NOCASE` makes `Alice` and `alice` collide, which avoids
  look-alike accounts. The original casing is still stored for display.
- **Country as an ISO 3166-1 alpha-2 code** (`US`, `CA`, `IN`, …). It's compact, standard, and easy to
  map to a name or flag in the UI. Both the `CHECK` and the server only validate the shape (two
  uppercase letters), not that the code is a real country.
- **Timestamps as `INTEGER` epoch milliseconds.** This matches `Date.now()` and the client's
  `GameResult.finishedAt`, and sorts and compares cheaply. (Alternative: ISO-8601 `TEXT`,
  which is easier to read in the `sqlite3` CLI.)
- **Duration in milliseconds**, not seconds, so close leaderboard times are not tied.
- **`result` and `difficulty` as constrained `TEXT`** rather than lookup tables. The sets are tiny and
  fixed; a `CHECK` keeps bad values out without extra joins. If difficulties ever gain data of their
  own (board size, custom boards), they can move to a `difficulties` table.
- **`STRICT` tables.** SQLite normally lets any value go in any column; `STRICT` (SQLite ≥ 3.37,
  we have 3.53) enforces the declared column types.
- **`ON DELETE CASCADE`** on both foreign keys. Deleting a user removes their results and sessions,
  so no orphaned rows remain (enforced because `server/db.ts` turns on `PRAGMA foreign_keys`).
- **Losses are stored.** They never appear on a fastest-time leaderboard, but they can be searched
  and are needed for per-user stats such as win rate.
- **Nullable `password_hash`.** `ALTER TABLE … ADD COLUMN` can't add a `NOT NULL` column without a
  default, and existing users had no password. A NULL hash never matches, so those users can't sign in.
  Running `npm run db:seed` replaces them with users who have passwords.
- **Only token hashes are stored** for sessions, and only scrypt hashes for passwords (salted, compared
  in constant time). See `server/auth/`.

## How the app uses the tables

Every account operation takes the user id from the session, never from the request body, so a user
can only read or change their own rows.

| Operation (endpoint)                      | Effect on the database                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| Create account (`POST /api/auth/register`) | `INSERT` into `users`, then a `sessions` row                                  |
| Sign in (`POST /api/auth/login`)           | Reads `password_hash`; inserts a `sessions` row and deletes expired sessions  |
| Sign out (`POST /api/auth/logout`)         | Deletes the current `sessions` row                                            |
| Submit score (`POST /api/results`)         | `INSERT` into `game_results` with the signed-in user's id                     |
| Search scores (`GET /api/results`)         | `SELECT` joining `game_results` and `users`, with optional filters            |
| Edit country (`PATCH /api/account`)        | `UPDATE users SET country`                                                    |
| Change password (`PUT /api/account/password`) | `UPDATE users SET password_hash`; deletes the user's other sessions        |
| Delete account (`DELETE /api/account`)     | `DELETE FROM users`; games and sessions go with it (cascade)                  |
| List my games (`GET /api/account/games`)   | `SELECT … WHERE user_id = ?` (uses `idx_game_results_user`)                   |
| Delete a game (`DELETE /api/account/games/:id`) | `DELETE … WHERE id = ? AND user_id = ?` (404 if it isn't yours)          |
| Delete all my games (`DELETE /api/account/games`) | `DELETE … WHERE user_id = ?`                                           |

Changing the password and deleting the account both require the current password.

**Not in the database:** limits on failed sign-in attempts and account creation
(`server/auth/rateLimit.ts`) are kept in the server's memory, so they reset when the server restarts.

## Mapping from the client

The game emits a `GameResult` object (`src/game/minesweeper.ts`) when a game ends:

| Client field (`GameResult`) | Column                      |
| --------------------------- | --------------------------- |
| `won: boolean`              | `result` (`'win'`/`'loss'`) |
| `timeMs`                    | `duration_ms`               |
| `finishedAt`                | `ended_at`                  |
| `difficulty`                | `difficulty`                |
| *(from the session)*        | `user_id`                   |

## Open questions

- **Username rules.** Usernames are 3–20 characters and unique ignoring case, but any characters
  are allowed. Should they be restricted (e.g. letters, digits, `_`)?
- **Trusting the client.** Durations come from the browser and could be faked. Is that acceptable
  for a class project, or should the server verify them?
- **Persistent rate limits.** Should failed-attempt counts move into a table so they survive
  restarts and work across several server processes?
- **Session cleanup.** Expired sessions are only deleted when someone signs in. Is a periodic
  cleanup needed?
