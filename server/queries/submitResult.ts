import type Database from 'better-sqlite3'
import type { SubmitResultRequest, SubmitResultResponse } from '../../src/shared/results.ts'

/*
 * ============================================================================
 *  YOUR SQL
 * ============================================================================
 *
 * Save one finished game for POST /api/results.
 *
 * The route only calls this for a signed-in user, so `userId` is an existing
 * users.id. Creating users is now handled by registration (POST /api/auth/register).
 *
 * `submission` has already been validated (see server/validation/submitResult.ts):
 *
 *   difficulty  'beginner' | 'intermediate' | 'expert'
 *   result      'win' | 'loss'
 *   durationMs  number         integer, 0 .. 24h
 *   endedAt     number         epoch ms, not in the future
 *
 * Tables (see server/migrations/):
 *
 *   game_results (id, user_id, duration_ms, result, ended_at, difficulty)
 *
 * Return { id }: the new game_results row id.
 */
export function submitResult(
  db: Database.Database,
  userId: number,
  submission: SubmitResultRequest,
): SubmitResultResponse {
  const insertGame = db.prepare(`
    INSERT INTO game_results (user_id, duration_ms, result, ended_at, difficulty)
    VALUES (@user_id, @durationMs, @result, @endedAt, @difficulty)
    RETURNING id
  `)

  const gameID = insertGame.get({ user_id: userId, ...submission })
  return gameID as SubmitResultResponse
}
