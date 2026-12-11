// Validates the JSON body of POST /api/results.
// Anything that reaches submitResult() has already passed these checks.

import type { DifficultyKey } from '../../src/game/minesweeper.ts'
import {
  DIFFICULTY_KEYS,
  MAX_DURATION_MS,
  OUTCOMES,
  type Outcome,
  type SubmitResultRequest,
} from '../../src/shared/results.ts'

type ParseResult = { ok: true; submission: SubmitResultRequest } | { ok: false; error: string }

/** How far in the future `endedAt` may be, to tolerate client clock skew. */
const CLOCK_SKEW_MS = 5 * 60 * 1000

export function parseSubmitResult(body: unknown, now = Date.now()): ParseResult {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'Expected a JSON object body' }
  const b = body as Record<string, unknown>
  const errors: string[] = []

  const difficulty = b.difficulty as DifficultyKey
  if (!DIFFICULTY_KEYS.includes(difficulty)) errors.push(`difficulty must be one of: ${DIFFICULTY_KEYS.join(', ')}`)

  const result = b.result as Outcome
  if (!OUTCOMES.includes(result)) errors.push(`result must be one of: ${OUTCOMES.join(', ')}`)

  const durationMs = b.durationMs
  if (!Number.isInteger(durationMs) || (durationMs as number) < 0 || (durationMs as number) > MAX_DURATION_MS) {
    errors.push(`durationMs must be an integer between 0 and ${MAX_DURATION_MS}`)
  }

  const endedAt = b.endedAt
  if (!Number.isInteger(endedAt) || (endedAt as number) <= 0 || (endedAt as number) > now + CLOCK_SKEW_MS) {
    errors.push('endedAt must be an epoch-ms timestamp that is not in the future')
  }

  if (errors.length) return { ok: false, error: errors.join('; ') }
  return {
    ok: true,
    submission: { difficulty, result, durationMs: durationMs as number, endedAt: endedAt as number },
  }
}
