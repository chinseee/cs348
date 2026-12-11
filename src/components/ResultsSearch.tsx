import { useRef, useState, type FormEvent } from 'react'
import { ApiError, searchResults } from '../api/results'
import { DIFFICULTIES, type DifficultyKey } from '../game/minesweeper'
import { countryName, flag } from '../lib/countries'
import {
  DIFFICULTY_KEYS,
  type Outcome,
  type ResultSearchFilters,
  type ResultSearchResponse,
  type SortKey,
  type SortOrder,
} from '../shared/results'
import './ResultsSearch.css'

const PAGE_SIZE = 25

/** Raw form values (strings, as the inputs hold them). */
interface FormState {
  username: string
  country: string
  difficulties: DifficultyKey[]
  result: '' | Outcome
  minSeconds: string
  maxSeconds: string
  fromDate: string // yyyy-mm-dd
  toDate: string // yyyy-mm-dd
  sort: SortKey
  order: SortOrder
}

const EMPTY_FORM: FormState = {
  username: '',
  country: '',
  difficulties: [],
  result: '',
  minSeconds: '',
  maxSeconds: '',
  fromDate: '',
  toDate: '',
  sort: 'duration',
  order: 'asc',
}

/** Local midnight of a yyyy-mm-dd string, as epoch ms. */
function localMidnight(date: string, addDays = 0): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d + addDays).getTime()
}

function secondsToMs(s: string): number | undefined {
  return s === '' ? undefined : Math.round(Number(s) * 1000)
}

/** Converts form values to API filters. Returns an error message for invalid input. */
function toFilters(form: FormState): ResultSearchFilters | string {
  const minDurationMs = secondsToMs(form.minSeconds)
  const maxDurationMs = secondsToMs(form.maxSeconds)
  if (minDurationMs !== undefined && maxDurationMs !== undefined && minDurationMs > maxDurationMs) {
    return 'Minimum duration is greater than maximum duration.'
  }
  const endedAfter = form.fromDate ? localMidnight(form.fromDate) : undefined
  // "To" date is inclusive in the UI, so send midnight of the following day as the exclusive bound.
  const endedBefore = form.toDate ? localMidnight(form.toDate, 1) : undefined
  if (endedAfter !== undefined && endedBefore !== undefined && endedAfter >= endedBefore) {
    return '"From" date is after "To" date.'
  }
  const country = form.country.trim().toUpperCase()
  if (country && !/^[A-Z]{2}$/.test(country)) return 'Country must be a 2-letter code, e.g. US.'

  return {
    username: form.username.trim() || undefined,
    country: country || undefined,
    // All or none checked both mean "any difficulty".
    difficulties:
      form.difficulties.length && form.difficulties.length < DIFFICULTY_KEYS.length
        ? form.difficulties
        : undefined,
    result: form.result || undefined,
    minDurationMs,
    maxDurationMs,
    endedAfter,
    endedBefore,
    sort: form.sort,
    order: form.order,
    limit: PAGE_SIZE,
    offset: 0,
  }
}

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(3)}s`
}

export function ResultsSearch() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [submitted, setSubmitted] = useState<ResultSearchFilters | null>(null)
  const [data, setData] = useState<ResultSearchResponse | null>(null)
  const [error, setError] = useState<{ message: string; notImplemented?: boolean } | null>(null)
  const [loading, setLoading] = useState(false)
  const inflight = useRef<AbortController | null>(null)

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  async function run(filters: ResultSearchFilters) {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setLoading(true)
    setError(null)
    setSubmitted(filters)
    try {
      setData(await searchResults(filters, controller.signal))
    } catch (err) {
      if (controller.signal.aborted) return
      setData(null)
      if (err instanceof ApiError) setError({ message: err.message, notImplemented: err.status === 501 })
      else setError({ message: 'Could not reach the API server. Is it running? (npm run dev)' })
    } finally {
      if (inflight.current === controller) setLoading(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const filters = toFilters(form)
    if (typeof filters === 'string') {
      setError({ message: filters })
      return
    }
    void run(filters)
  }

  function goToPage(offset: number) {
    if (submitted) void run({ ...submitted, offset })
  }

  const toggleDifficulty = (key: DifficultyKey) =>
    set(
      'difficulties',
      form.difficulties.includes(key) ? form.difficulties.filter((d) => d !== key) : [...form.difficulties, key],
    )

  const countryHint = countryName(form.country.trim().toUpperCase())
  const page = submitted ? Math.floor(submitted.offset / submitted.limit) + 1 : 1
  const pages = data && submitted ? Math.max(1, Math.ceil(data.total / submitted.limit)) : 1

  return (
    <div className="results-search">
      <form className="filters" onSubmit={onSubmit}>
        <label className="field">
          <span>Username</span>
          <input
            type="search"
            value={form.username}
            maxLength={20}
            placeholder="Any player"
            onChange={(e) => set('username', e.target.value)}
          />
        </label>

        <label className="field">
          <span>Country</span>
          <input
            type="text"
            value={form.country}
            maxLength={2}
            placeholder="e.g. US"
            autoCapitalize="characters"
            onChange={(e) => set('country', e.target.value.toUpperCase())}
          />
          <small className="hint">{countryHint ? `${flag(form.country)} ${countryHint}` : 'ISO 2-letter code'}</small>
        </label>

        <fieldset className="field">
          <legend>Duration (seconds)</legend>
          <div className="range">
            <input
              type="number"
              min={0}
              step="0.001"
              placeholder="Min"
              aria-label="Minimum duration in seconds"
              value={form.minSeconds}
              onChange={(e) => set('minSeconds', e.target.value)}
            />
            <span aria-hidden="true">–</span>
            <input
              type="number"
              min={0}
              step="0.001"
              placeholder="Max"
              aria-label="Maximum duration in seconds"
              value={form.maxSeconds}
              onChange={(e) => set('maxSeconds', e.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Date played</legend>
          <div className="range">
            <input
              type="date"
              aria-label="From date"
              value={form.fromDate}
              onChange={(e) => set('fromDate', e.target.value)}
            />
            <span aria-hidden="true">–</span>
            <input
              type="date"
              aria-label="To date"
              value={form.toDate}
              onChange={(e) => set('toDate', e.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Difficulty</legend>
          <div className="options">
            {DIFFICULTY_KEYS.map((key) => (
              <label key={key} className="option">
                <input
                  type="checkbox"
                  checked={form.difficulties.includes(key)}
                  onChange={() => toggleDifficulty(key)}
                />
                {DIFFICULTIES[key].label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Result</legend>
          <div className="options">
            {(
              [
                ['', 'Any'],
                ['win', 'Win'],
                ['loss', 'Loss'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="option">
                <input
                  type="radio"
                  name="result"
                  checked={form.result === value}
                  onChange={() => set('result', value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Sort by</legend>
          <div className="range">
            <select value={form.sort} onChange={(e) => set('sort', e.target.value as SortKey)} aria-label="Sort by">
              <option value="duration">Duration</option>
              <option value="date">Date played</option>
              <option value="username">Username</option>
            </select>
            <select value={form.order} onChange={(e) => set('order', e.target.value as SortOrder)} aria-label="Order">
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </div>
        </fieldset>

        <div className="actions">
          <button type="button" className="btn" onClick={() => setForm(EMPTY_FORM)}>
            Clear
          </button>
          <button type="submit" className="btn btn--primary" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>
      </form>

      {error && (
        <div className={error.notImplemented ? 'notice notice--info' : 'notice notice--error'} role="alert">
          {error.notImplemented ? (
            <>
              <strong>Search query not written yet.</strong> Implement <code>searchResults()</code> in{' '}
              <code>server/queries/searchResults.ts</code>.
            </>
          ) : (
            error.message
          )}
        </div>
      )}

      {data && (
        <section className="results" aria-busy={loading}>
          <div className="results__meta">
            {data.total === 0 ? 'No matching games.' : `${data.total} matching game${data.total === 1 ? '' : 's'}`}
          </div>
          {data.rows.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Player</th>
                    <th scope="col">Country</th>
                    <th scope="col">Difficulty</th>
                    <th scope="col">Result</th>
                    <th scope="col" className="num">
                      Duration
                    </th>
                    <th scope="col">Played</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row, i) => (
                    <tr key={row.id}>
                      <td className="num muted">{(submitted?.offset ?? 0) + i + 1}</td>
                      <td>{row.username}</td>
                      <td title={countryName(row.country)}>
                        {flag(row.country)} {row.country}
                      </td>
                      <td>{DIFFICULTIES[row.difficulty]?.label ?? row.difficulty}</td>
                      <td>
                        <span className={`badge badge--${row.result}`}>{row.result === 'win' ? 'Win' : 'Loss'}</span>
                      </td>
                      <td className="num">{formatDuration(row.durationMs)}</td>
                      <td>{new Date(row.endedAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {submitted && data.total > submitted.limit && (
            <div className="pager">
              <button
                type="button"
                className="btn"
                disabled={loading || submitted.offset === 0}
                onClick={() => goToPage(Math.max(0, submitted.offset - submitted.limit))}
              >
                ← Prev
              </button>
              <span>
                Page {page} of {pages}
              </span>
              <button
                type="button"
                className="btn"
                disabled={loading || page >= pages}
                onClick={() => goToPage(submitted.offset + submitted.limit)}
              >
                Next →
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
