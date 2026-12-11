import { Router, type Response } from 'express'
import type Database from 'better-sqlite3'
import type { AccountGamesResponse, AuthResponse } from '../../src/shared/account.ts'
import { hashPassword, verifyPassword } from '../auth/passwords.ts'
import { failedPasswordsByUser, sendTooManyRequests, userKey } from '../auth/rateLimit.ts'
import {
  clearSessionCookie,
  deleteOtherSessions,
  readSessionToken,
  requireUser,
  signedInUser,
} from '../auth/sessions.ts'
import { sendError } from '../errors.ts'
import {
  deleteAllUserGames,
  deleteUser,
  deleteUserGame,
  getPasswordHash,
  listUserGames,
  updateCountry,
  updatePasswordHash,
} from '../queries/accounts.ts'
import { parseChangePassword, parseDeleteAccount, parseUpdateAccount } from '../validation/account.ts'

/** Endpoints for the signed-in user's own account. All require a session. */
export function accountRouter(db: Database.Database): Router {
  const router = Router()
  router.use(requireUser)

  // PATCH /api/account { country } → { user }
  router.patch('/', (req, res) => {
    const parsed = parseUpdateAccount(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      const user = updateCountry(db, signedInUser(res).id, parsed.value.country)
      res.json({ user } satisfies AuthResponse)
    } catch (err) {
      sendError(res, err, 'Updating the account')
    }
  })

  /**
   * Checks the signed-in user's password, sharing the sign-in attempt limit so these
   * endpoints can't be used to guess passwords. Sends the error response and returns false on failure.
   */
  async function confirmPassword(res: Response, password: string): Promise<boolean> {
    const user = signedInUser(res)
    const key = userKey(user.username)
    // Counted before verifying so parallel requests can't all pass; a correct password resets it.
    const wait = failedPasswordsByUser.tryAcquire(key)
    if (wait > 0) {
      sendTooManyRequests(res, wait, 'incorrect password attempts')
      return false
    }
    let valid: boolean
    try {
      const hash = getPasswordHash(db, user.id)
      valid = hash !== null && (await verifyPassword(password, hash))
    } catch (err) {
      failedPasswordsByUser.release(key)
      throw err
    }
    if (!valid) {
      // 403, not 401: the session is fine, only the confirmation failed.
      res.status(403).json({ error: 'That password is incorrect.' })
      return false
    }
    failedPasswordsByUser.reset(key)
    return true
  }

  // PUT /api/account/password { currentPassword, newPassword } → 204; signs out other devices
  router.put('/password', async (req, res) => {
    const parsed = parseChangePassword(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      if (!(await confirmPassword(res, parsed.value.currentPassword))) return
      const userId = signedInUser(res).id
      updatePasswordHash(db, userId, await hashPassword(parsed.value.newPassword))
      deleteOtherSessions(db, userId, readSessionToken(req))
      res.status(204).end()
    } catch (err) {
      sendError(res, err, 'Changing the password')
    }
  })

  // DELETE /api/account { password } → 204; deletes the user, their games and sessions
  router.delete('/', async (req, res) => {
    const parsed = parseDeleteAccount(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      if (!(await confirmPassword(res, parsed.value.password))) return
      deleteUser(db, signedInUser(res).id)
      clearSessionCookie(res)
      res.status(204).end()
    } catch (err) {
      sendError(res, err, 'Deleting the account')
    }
  })

  // GET /api/account/games → { games } (newest first)
  router.get('/games', (_req, res) => {
    try {
      res.json({ games: listUserGames(db, signedInUser(res).id) } satisfies AccountGamesResponse)
    } catch (err) {
      sendError(res, err, 'Loading your games')
    }
  })

  // DELETE /api/account/games/:id → 204, or 404 if it isn't one of your games
  router.delete('/games/:id', (req, res) => {
    const gameId = Number(req.params.id)
    if (!Number.isSafeInteger(gameId) || gameId <= 0) {
      res.status(400).json({ error: 'Invalid game id' })
      return
    }
    try {
      if (!deleteUserGame(db, signedInUser(res).id, gameId)) {
        res.status(404).json({ error: 'Game not found.' })
        return
      }
      res.status(204).end()
    } catch (err) {
      sendError(res, err, 'Deleting the game')
    }
  })

  // DELETE /api/account/games → { deleted }
  router.delete('/games', (_req, res) => {
    try {
      res.json({ deleted: deleteAllUserGames(db, signedInUser(res).id) })
    } catch (err) {
      sendError(res, err, 'Deleting your games')
    }
  })

  return router
}
