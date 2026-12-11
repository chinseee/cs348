import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { loadUser } from './auth/sessions.ts'
import { DB_PATH, openDatabase } from './db.ts'
import { HttpError } from './errors.ts'
import { accountRouter } from './routes/account.ts'
import { authRouter } from './routes/auth.ts'
import { resultsRouter } from './routes/results.ts'

const PORT = Number(process.env.PORT ?? 3001)
/** The production build of the website (`npm run build`). Served when it exists. */
const DIST_DIR = path.resolve(import.meta.dirname, '..', 'dist')
const HAS_SITE = fs.existsSync(path.join(DIST_DIR, 'index.html'))

const db = openDatabase()
const app = express()

// Behind a reverse proxy (e.g. Caddy), set TRUST_PROXY=1 so req.ip is the visitor's address (for the
// per-IP limits) and req.secure reflects HTTPS (for the cookie's Secure flag). Leave it unset when
// clients connect directly, or they could fake their address with an X-Forwarded-For header.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY)
  app.set('trust proxy', Number.isInteger(hops) ? hops : process.env.TRUST_PROXY)
}

app.use(express.json())

app.get('/api/health', (_req, res) => {
  const { version } = db.prepare('SELECT sqlite_version() AS version').get() as { version: string }
  res.json({ ok: true, sqlite: version })
})

app.use(loadUser(db)) // sets res.locals.user from the session cookie
app.use('/api/auth', authRouter(db))
app.use('/api/account', accountRouter(db))
app.use('/api/results', resultsRouter(db))
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

// The website itself. In development Vite serves it instead, so this is skipped until a build exists.
if (HAS_SITE) {
  app.use(express.static(DIST_DIR, { index: false }))
  // Any other GET is a page of the single-page app.
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
}

// Errors thrown outside route handlers (e.g. malformed JSON bodies): reply with JSON, never a stack trace.
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err)
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  const status = (err as { status?: unknown }).status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: status === 400 ? 'Malformed request body' : 'Bad request' })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Internal server error' })
})

const server = app.listen(PORT, () => {
  const site = HAS_SITE ? ` + website from ${DIST_DIR}` : ''
  console.log(`API listening on http://localhost:${PORT}${site} (db: ${DB_PATH})`)
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
