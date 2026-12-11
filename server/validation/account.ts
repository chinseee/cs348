// Validates JSON bodies for the auth and account endpoints.

import {
  countryError,
  passwordError,
  usernameError,
  type ChangePasswordRequest,
  type DeleteAccountRequest,
  type LoginRequest,
  type RegisterRequest,
  type UpdateAccountRequest,
} from '../../src/shared/account.ts'

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

function asObject(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function finish<T>(errors: (string | null)[], value: T): Parsed<T> {
  const messages = errors.filter((e): e is string => e !== null)
  return messages.length ? { ok: false, error: messages.join(' ') } : { ok: true, value }
}

export function parseRegister(body: unknown): Parsed<RegisterRequest> {
  const b = asObject(body)
  if (!b) return { ok: false, error: 'Expected a JSON object body' }
  const username = str(b.username).trim()
  const password = str(b.password)
  const country = str(b.country).trim().toUpperCase()
  return finish([usernameError(username), passwordError(password), countryError(country)], {
    username,
    password,
    country,
  })
}

export function parseLogin(body: unknown): Parsed<LoginRequest> {
  const b = asObject(body)
  if (!b) return { ok: false, error: 'Expected a JSON object body' }
  const username = str(b.username).trim()
  const password = str(b.password)
  // Don't apply the registration rules here: just reject obviously empty input.
  if (!username || !password) return { ok: false, error: 'Enter your username and password.' }
  return { ok: true, value: { username, password } }
}

export function parseChangePassword(body: unknown): Parsed<ChangePasswordRequest> {
  const b = asObject(body)
  if (!b) return { ok: false, error: 'Expected a JSON object body' }
  const currentPassword = str(b.currentPassword)
  const newPassword = str(b.newPassword)
  if (!currentPassword) return { ok: false, error: 'Enter your current password.' }
  const problem = passwordError(newPassword)
  if (problem) return { ok: false, error: problem }
  if (newPassword === currentPassword) return { ok: false, error: 'New password must be different.' }
  return { ok: true, value: { currentPassword, newPassword } }
}

export function parseDeleteAccount(body: unknown): Parsed<DeleteAccountRequest> {
  const b = asObject(body)
  if (!b) return { ok: false, error: 'Expected a JSON object body' }
  const password = str(b.password)
  if (!password) return { ok: false, error: 'Enter your password to confirm.' }
  return { ok: true, value: { password } }
}

export function parseUpdateAccount(body: unknown): Parsed<UpdateAccountRequest> {
  const b = asObject(body)
  if (!b) return { ok: false, error: 'Expected a JSON object body' }
  const country = str(b.country).trim().toUpperCase()
  return finish([countryError(country)], { country })
}
