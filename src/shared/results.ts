// Types shared by the client and the API server for searching game results.
// Both sides import this file, so the query-string format only lives here.

import type { DifficultyKey } from '../game/minesweeper.ts'

export const DIFFICULTY_KEYS = ['beginner', 'intermediate', 'expert'] as const satisfies readonly DifficultyKey[]
export const OUTCOMES = ['win', 'loss'] as const
export const SORT_KEYS = ['duration', 'date', 'username'] as const
export const SORT_ORDERS = ['asc', 'desc'] as const
export const MAX_PAGE_SIZE = 100

export type Outcome = (typeof OUTCOMES)[number]
export type SortKey = (typeof SORT_KEYS)[number]
export type SortOrder = (typeof SORT_ORDERS)[number]

/** Every filter is optional; an omitted filter means "don't filter on this". */
export interface ResultSearchFilters {
  username?: string
  /** ISO 3166-1 alpha-2, upper case (e.g. "US"). */
  country?: string
  /** Match any of these. Omitted or empty = all difficulties. */
  difficulties?: DifficultyKey[]
  result?: Outcome
  /** Inclusive bounds, in milliseconds. */
  minDurationMs?: number
  maxDurationMs?: number
  /** Epoch ms. `endedAfter` is inclusive, `endedBefore` is exclusive: [endedAfter, endedBefore). */
  endedAfter?: number
  endedBefore?: number
  sort: SortKey
  order: SortOrder
  limit: number
  offset: number
}

/** One row of search output (a game result joined with its user). */
export interface GameResultRow {
  id: number
  username: string
  country: string
  difficulty: DifficultyKey
  result: Outcome
  durationMs: number
  endedAt: number
}

export interface ResultSearchResponse {
  rows: GameResultRow[]
  /** Total matching rows, ignoring limit/offset (for pagination). */
  total: number
}

/** Longest game the server will accept (24 h), in ms. */
export const MAX_DURATION_MS = 24 * 60 * 60 * 1000

/** Body of POST /api/results: one finished game. The player is the signed-in user. */
export interface SubmitResultRequest {
  difficulty: DifficultyKey
  result: Outcome
  durationMs: number
  /** Epoch ms when the game ended. */
  endedAt: number
}

export interface SubmitResultResponse {
  /** id of the new game_results row. */
  id: number
}

/** Serializes filters into the query string sent to GET /api/results. */
export function toSearchParams(f: ResultSearchFilters): URLSearchParams {
  const p = new URLSearchParams()
  if (f.username) p.set('username', f.username)
  if (f.country) p.set('country', f.country)
  if (f.difficulties?.length) p.set('difficulty', f.difficulties.join(','))
  if (f.result) p.set('result', f.result)
  if (f.minDurationMs != null) p.set('minDurationMs', String(f.minDurationMs))
  if (f.maxDurationMs != null) p.set('maxDurationMs', String(f.maxDurationMs))
  if (f.endedAfter != null) p.set('endedAfter', String(f.endedAfter))
  if (f.endedBefore != null) p.set('endedBefore', String(f.endedBefore))
  p.set('sort', f.sort)
  p.set('order', f.order)
  p.set('limit', String(f.limit))
  p.set('offset', String(f.offset))
  return p
}
