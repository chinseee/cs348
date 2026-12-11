import type {
  AccountGame,
  AccountGamesResponse,
  AuthResponse,
  ChangePasswordRequest,
  DeleteAccountRequest,
  LoginRequest,
  PublicUser,
  RegisterRequest,
  UpdateAccountRequest,
} from '../shared/account'
import { request } from './client'

export async function fetchCurrentUser(): Promise<PublicUser | null> {
  return (await request<AuthResponse>('GET', '/api/auth/me')).user
}

export async function register(body: RegisterRequest): Promise<PublicUser> {
  return (await request<AuthResponse>('POST', '/api/auth/register', body)).user!
}

export async function login(body: LoginRequest): Promise<PublicUser> {
  return (await request<AuthResponse>('POST', '/api/auth/login', body)).user!
}

export async function logout(): Promise<void> {
  await request<void>('POST', '/api/auth/logout')
}

export async function updateAccount(body: UpdateAccountRequest): Promise<PublicUser> {
  return (await request<AuthResponse>('PATCH', '/api/account', body)).user!
}

/** Changes the password; other signed-in devices are signed out. */
export async function changePassword(body: ChangePasswordRequest): Promise<void> {
  await request<void>('PUT', '/api/account/password', body)
}

/** Permanently deletes the account and all of its games. */
export async function deleteAccount(body: DeleteAccountRequest): Promise<void> {
  await request<void>('DELETE', '/api/account', body)
}

export async function fetchMyGames(signal?: AbortSignal): Promise<AccountGame[]> {
  return (await request<AccountGamesResponse>('GET', '/api/account/games', undefined, signal)).games
}

export async function deleteMyGame(id: number): Promise<void> {
  await request<void>('DELETE', `/api/account/games/${id}`)
}

export async function deleteAllMyGames(): Promise<number> {
  return (await request<{ deleted: number }>('DELETE', '/api/account/games')).deleted
}
