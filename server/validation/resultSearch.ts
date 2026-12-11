// Turns the raw query string from GET /api/results into validated ResultSearchFilters.
// Anything that reaches searchResults() has already passed these checks.

import type { DifficultyKey } from '../../src/game/minesweeper.ts'
import {
  DIFFICULTY_KEYS,
  MAX_PAGE_SIZE,
  OUTCOMES,
  SORT_KEYS,
  SORT_ORDERS,
  type ResultSearchFilters,
} from '../../src/shared/results.ts'

type ParseResult = { ok: true; filters: ResultSearchFilters } | { ok: false; error: string }

function first(query: Record<string, unknown>, key: string): string | undefined {
  const raw = query[key]
  const v = Array.isArray(raw) ? raw[0] : raw
  if (typeof v !== 'string') return undefined
  const trimmed = v.trim()
  return trimmed === '' ? undefined : trimmed
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined
}

export function parseResultSearch(query: Record<string, unknown>): ParseResult {
  const errors: string[] = []

  const int = (key: string, min = 0, max = Number.MAX_SAFE_INTEGER): number | undefined => {
    const v = first(query, key)
    if (v === undefined) return undefined
    const n = Number(v)
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.push(`${key} must be an integer between ${min} and ${max}`)
      return undefined
    }
    return n
  }

  const enumParam = <T extends string>(key: string, allowed: readonly T[]): T | undefined => {
    const v = first(query, key)
    if (v === undefined) return undefined
    const match = oneOf(v, allowed)
    if (!match) errors.push(`${key} must be one of: ${allowed.join(', ')}`)
    return match
  }

  const username = first(query, 'username')
  if (username !== undefined && username.length > 20) errors.push('username must be at most 20 characters')

  let country = first(query, 'country')
  if (country !== undefined) {
    if (!/^[A-Za-z]{2}$/.test(country)) errors.push('country must be a 2-letter ISO code')
    country = country.toUpperCase()
  }

  let difficulties: DifficultyKey[] | undefined
  const difficultyRaw = first(query, 'difficulty')
  if (difficultyRaw !== undefined) {
    const parts = [...new Set(difficultyRaw.split(',').map((s) => s.trim()).filter(Boolean))]
    const bad = parts.filter((d) => !oneOf(d, DIFFICULTY_KEYS))
    if (bad.length) errors.push(`unknown difficulty: ${bad.join(', ')}`)
    else difficulties = parts as DifficultyKey[]
  }

  const result = enumParam('result', OUTCOMES)
  const minDurationMs = int('minDurationMs')
  const maxDurationMs = int('maxDurationMs')
  const endedAfter = int('endedAfter')
  const endedBefore = int('endedBefore')
  const sort = enumParam('sort', SORT_KEYS) ?? 'duration'
  const order = enumParam('order', SORT_ORDERS) ?? 'asc'
  const limit = int('limit', 1, MAX_PAGE_SIZE) ?? 25
  const offset = int('offset') ?? 0

  if (minDurationMs !== undefined && maxDurationMs !== undefined && minDurationMs > maxDurationMs) {
    errors.push('minDurationMs must not exceed maxDurationMs')
  }
  if (endedAfter !== undefined && endedBefore !== undefined && endedAfter >= endedBefore) {
    errors.push('endedAfter must be before endedBefore')
  }

  if (errors.length) return { ok: false, error: errors.join('; ') }
  return {
    ok: true,
    filters: {
      username,
      country,
      difficulties,
      result,
      minDurationMs,
      maxDurationMs,
      endedAfter,
      endedBefore,
      sort,
      order,
      limit,
      offset,
    },
  }
}
