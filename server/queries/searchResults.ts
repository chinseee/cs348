import type Database from 'better-sqlite3'
import type { GameResultRow, ResultSearchFilters, ResultSearchResponse, SortKey } from '../../src/shared/results.ts'

/*
 * ============================================================================
 *  YOUR SQL GOES HERE
 * ============================================================================
 *
 * Build and run the search query for GET /api/results.
 *
 * `filters` has already been validated (see server/validation/resultSearch.ts):
 *
 *   username?       string                 match on users.username (exact? partial? your call)
 *   country?        string                 2-letter code, already upper-cased
 *   difficulties?   DifficultyKey[]        match ANY of these (non-empty if present)
 *   result?         'win' | 'loss'
 *   minDurationMs?  number                 inclusive
 *   maxDurationMs?  number                 inclusive
 *   endedAfter?     number (epoch ms)      inclusive
 *   endedBefore?    number (epoch ms)      exclusive
 *   sort            'duration' | 'date' | 'username'
 *   order           'asc' | 'desc'
 *   limit           1..100
 *   offset          >= 0
 *
 * Tables (see docs/database-design.md):
 *
 *   users        (id, username, country, date_joined)
 *   game_results (id, user_id, duration_ms, result, ended_at, difficulty)
 *
 * Return { rows, total }:
 *   rows  - one GameResultRow per match, with camelCase keys:
 *           { id, username, country, difficulty, result, durationMs, endedAt }
 *           (tip: alias columns in SQL, e.g. `g.duration_ms AS durationMs`)
 *   total - number of matches ignoring limit/offset
 *
 * Reminders:
 *   - Bind every value with `?` placeholders and pass them to .all()/.get().
 *     Never put a filter value into the SQL string itself.
 *   - Column names and ASC/DESC can't be bound; choose them from a fixed map
 *     keyed by `filters.sort` / `filters.order`.
 *   - Add a tiebreaker (e.g. `, g.id`) to ORDER BY so pages are stable.
 *
 * Until this is written, the endpoint responds 501 and the UI says so.
 */
export function searchResults(db: Database.Database, filters: ResultSearchFilters): ResultSearchResponse {
  const where: string[] = []
  const params: Record<string, unknown> = { limit: filters.limit, offset: filters.offset }

  let sql = ` FROM game_results AS g
    JOIN users AS u
      ON g.user_id = u.id`

  if (filters.difficulties !== undefined) {
    const placeholders = filters.difficulties.map((diff, i) => {
      const paramName = `diff${i}`
      params[paramName] = diff
      return `@${paramName}`
    })
    where.push(`g.difficulty IN (${placeholders.join(', ')})`)
  }

  if (filters.username !== undefined) {
    where.push('u.username = @username')
    params.username = filters.username
  }

  if (filters.country !== undefined) {
    where.push('u.country = @country')
    params.country = filters.country
  }

  if (filters.result !== undefined) {
    where.push('g.result = @result')
    params.result = filters.result
  }

  if (filters.minDurationMs !== undefined) {
    where.push('g.duration_ms >= @minDurationMs')
    params.minDurationMs = filters.minDurationMs
  }

  if (filters.maxDurationMs !== undefined) {
    where.push('g.duration_ms <= @maxDurationMs')
    params.maxDurationMs = filters.maxDurationMs
  }

  if (filters.endedAfter !== undefined) {
    where.push('g.ended_at >= @endedAfter')
    params.endedAfter = filters.endedAfter
  }

  if (filters.endedBefore !== undefined) {
    where.push('g.ended_at < @endedBefore')
    params.endedBefore = filters.endedBefore
  }

  if (where.length > 0) {
    sql += ' WHERE ' + where.join(' AND ')
  }

  const sortCols: Record<SortKey, string> = {
    'duration': 'g.duration_ms',
    'date': 'g.ended_at',
    'username': 'u.username'
  }

  const { total } = db.prepare(`SELECT COUNT(*) AS total` + sql).get(params) as { total: number }

  if (filters.sort in sortCols) {
    sql += ` ORDER BY ${sortCols[filters.sort]} ${filters.order}, g.id ASC`
  }
  else {
    sql += ` ORDER BY g.id ASC`
  }

  sql += ` LIMIT @limit OFFSET @offset`

  const rows = db.prepare(`SELECT
    g.id AS id,
    u.username AS username,
    u.country AS country,
    g.difficulty AS difficulty,
    g.result AS result,
    g.duration_ms AS durationMs,
    g.ended_at AS endedAt` + sql
  ).all(params) as GameResultRow[]
  return { rows, total }
}
