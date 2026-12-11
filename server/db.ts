import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

/** Path to the SQLite file. Override with DB_PATH (use ":memory:" for throwaway runs). */
export const DB_PATH = process.env.DB_PATH ?? path.resolve(import.meta.dirname, '..', 'data', 'minesweeper.db')

const MIGRATIONS_DIR = path.join(import.meta.dirname, 'migrations')

export function openDatabase(file: string = DB_PATH): Database.Database {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file)
  db.pragma('journal_mode = WAL') // better concurrency for a web server
  db.pragma('foreign_keys = ON')
  migrate(db)
  return db
}

/**
 * Applies every migrations/NNN_name.sql whose number is above `PRAGMA user_version`, in order,
 * each in its own transaction. user_version then records the last migration applied.
 */
function migrate(db: Database.Database): void {
  const current = db.pragma('user_version', { simple: true }) as number
  const pending = fs
    .readdirSync(MIGRATIONS_DIR)
    .map((name) => ({ name, version: Number(/^(\d+)_.*\.sql$/.exec(name)?.[1]) }))
    .filter((m) => Number.isInteger(m.version) && m.version > current)
    .sort((a, b) => a.version - b.version)

  for (const { name, version } of pending) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.pragma(`user_version = ${version}`)
    })()
  }
}
