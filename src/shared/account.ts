// Types and validation rules for accounts, shared by the client and the API server.

import type { DifficultyKey } from '../game/minesweeper.ts'
import type { Outcome } from './results.ts'

export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 20
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

/** A user as the API exposes it (never includes the password hash). */
export interface PublicUser {
  id: number
  username: string
  country: string
  /** Epoch ms. */
  dateJoined: number
}

export interface RegisterRequest {
  username: string
  password: string
  country: string
}

export interface LoginRequest {
  username: string
  password: string
}

/** GET /api/auth/me, POST /api/auth/login, POST /api/auth/register. `null` = signed out. */
export interface AuthResponse {
  user: PublicUser | null
}

export interface UpdateAccountRequest {
  country: string
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface DeleteAccountRequest {
  /** Current password, to confirm. */
  password: string
}

/** One of the signed-in user's own games. */
export interface AccountGame {
  id: number
  difficulty: DifficultyKey
  result: Outcome
  durationMs: number
  endedAt: number
}

export interface AccountGamesResponse {
  games: AccountGame[]
}

// ---- validation (returns an error message, or null when valid) ----

export function usernameError(username: string): string | null {
  const u = username.trim()
  if (u.length < USERNAME_MIN_LENGTH || u.length > USERNAME_MAX_LENGTH) {
    return `Username must be ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} characters.`
  }
  return null
}

export function passwordError(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  if (password.length > PASSWORD_MAX_LENGTH) return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`
  return null
}

export function countryError(country: string): string | null {
  return /^[A-Z]{2}$/.test(country.trim().toUpperCase()) ? null : 'Country must be a 2-letter code, e.g. US.'
}
