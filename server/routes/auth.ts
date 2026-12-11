import { Router } from 'express'
import type Database from 'better-sqlite3'
import type { AuthResponse } from '../../src/shared/account.ts'
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../auth/passwords.ts'
import {
  failedLoginsByIp,
  failedPasswordsByUser,
  registrationsByIp,
  sendTooManyRequests,
  userKey,
} from '../auth/rateLimit.ts'
import {
  clearSessionCookie,
  createSession,
  currentUser,
  deleteSession,
  readSessionToken,
  setSessionCookie,
} from '../auth/sessions.ts'
import { sendError } from '../errors.ts'
import { createUser, findUserCredentials } from '../queries/accounts.ts'
import { parseLogin, parseRegister } from '../validation/account.ts'

export function authRouter(db: Database.Database): Router {
  const router = Router()

  // GET /api/auth/me → { user } (null when signed out)
  router.get('/me', (_req, res) => {
    res.json({ user: currentUser(res) } satisfies AuthResponse)
  })

  // POST /api/auth/register { username, password, country } → 201 { user }, signed in
  router.post('/register', async (req, res) => {
    const parsed = parseRegister(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const ipKey = req.ip ?? 'unknown'
    // Counted up front so parallel requests can't all slip under the limit; taken back on failure.
    const wait = registrationsByIp.tryAcquire(ipKey)
    if (wait > 0) {
      sendTooManyRequests(res, wait, 'new accounts from this network')
      return
    }
    try {
      const { username, password, country } = parsed.value
      const user = createUser(db, { username, country, passwordHash: await hashPassword(password) })
      setSessionCookie(req, res, createSession(db, user.id))
      res.status(201).json({ user } satisfies AuthResponse)
    } catch (err) {
      registrationsByIp.release(ipKey)
      sendError(res, err, 'Registration')
    }
  })

  // POST /api/auth/login { username, password } → { user }, signed in
  router.post('/login', async (req, res) => {
    const parsed = parseLogin(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const { username, password } = parsed.value
    const accountKey = userKey(username)
    const ipKey = req.ip ?? 'unknown'
    // Count this attempt as a failure *before* checking the password, so guesses sent in parallel
    // can't all pass the limit while scrypt runs. A correct password takes the count back.
    const userWait = failedPasswordsByUser.tryAcquire(accountKey)
    if (userWait > 0) {
      sendTooManyRequests(res, userWait, 'failed sign-in attempts')
      return
    }
    const ipWait = failedLoginsByIp.tryAcquire(ipKey)
    if (ipWait > 0) {
      failedPasswordsByUser.release(accountKey)
      sendTooManyRequests(res, ipWait, 'failed sign-in attempts')
      return
    }
    try {
      const found = findUserCredentials(db, username)
      const valid = found?.passwordHash
        ? await verifyPassword(password, found.passwordHash)
        : await verifyAgainstDummy(password)
      if (!found || !valid) {
        // Already counted above. Same message either way, so it doesn't reveal which part was wrong.
        res.status(401).json({ error: 'Incorrect username or password.' })
        return
      }
      failedPasswordsByUser.reset(accountKey)
      failedLoginsByIp.release(ipKey)
      setSessionCookie(req, res, createSession(db, found.user.id))
      res.json({ user: found.user } satisfies AuthResponse)
    } catch (err) {
      failedPasswordsByUser.release(accountKey)
      failedLoginsByIp.release(ipKey)
      sendError(res, err, 'Sign-in')
    }
  })

  // POST /api/auth/logout → 204
  router.post('/logout', (req, res) => {
    const token = readSessionToken(req)
    if (token) deleteSession(db, token)
    clearSessionCookie(res)
    res.status(204).end()
  })

  return router
}
