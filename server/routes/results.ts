import { Router } from 'express'
import type Database from 'better-sqlite3'
import { requireUser, signedInUser } from '../auth/sessions.ts'
import { sendError } from '../errors.ts'
import { searchResults } from '../queries/searchResults.ts'
import { submitResult } from '../queries/submitResult.ts'
import { parseResultSearch } from '../validation/resultSearch.ts'
import { parseSubmitResult } from '../validation/submitResult.ts'

export function resultsRouter(db: Database.Database): Router {
  const router = Router()

  // GET /api/results?username=&country=&difficulty=&result=&minDurationMs=&maxDurationMs=
  //                 &endedAfter=&endedBefore=&sort=&order=&limit=&offset=
  router.get('/', (req, res) => {
    const parsed = parseResultSearch(req.query as Record<string, unknown>)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      res.json(searchResults(db, parsed.filters))
    } catch (err) {
      sendError(res, err, 'Search')
    }
  })

  // POST /api/results  { difficulty, result, durationMs, endedAt }  (signed in) → 201 { id }
  router.post('/', requireUser, (req, res) => {
    const parsed = parseSubmitResult(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      res.status(201).json(submitResult(db, signedInUser(res).id, parsed.submission))
    } catch (err) {
      sendError(res, err, 'Submitting the score')
    }
  })

  return router
}
