import { useId, useEffect, useState, type FormEvent } from 'react'
import {
  changePassword,
  deleteAccount,
  deleteAllMyGames,
  deleteMyGame,
  fetchMyGames,
  logout,
  updateAccount,
} from '../api/account'
import { ApiError, errorMessage } from '../api/client'
import { DIFFICULTIES } from '../game/minesweeper'
import { countryName, flag } from '../lib/countries'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  countryError,
  passwordError,
  type AccountGame,
  type PublicUser,
} from '../shared/account'
import { AuthForm } from './AuthForm'
import './AccountPanel.css'

interface AccountPanelProps {
  user: PublicUser | null
  /** Called with the new user after sign-in / profile edits, or null after sign-out or an expired session. */
  onUserChange: (user: PublicUser | null) => void
  /** Bumped by the parent when a score is submitted, so the games list reloads. */
  gamesVersion: number
}

export function AccountPanel({ user, onUserChange, gamesVersion }: AccountPanelProps) {
  if (!user) {
    return (
      <div className="account">
        <section className="card account__signin">
          <h2>Your account</h2>
          <p className="muted">Sign in to save scores, change your country, and manage your games.</p>
          <AuthForm onAuthenticated={onUserChange} />
        </section>
      </div>
    )
  }
  // Keyed by user id so all state resets if a different user signs in.
  return <SignedInAccount key={user.id} user={user} onUserChange={onUserChange} gamesVersion={gamesVersion} />
}

function SignedInAccount({ user, onUserChange, gamesVersion }: AccountPanelProps & { user: PublicUser }) {
  return (
    <div className="account">
      <ProfileCard user={user} onUserChange={onUserChange} />
      <GamesCard onUserChange={onUserChange} gamesVersion={gamesVersion} />
      <SecurityCard user={user} onUserChange={onUserChange} />
    </div>
  )
}

/** Turns a 401 (session expired) into a local sign-out; returns the message to show otherwise. */
function handleError(err: unknown, onUserChange: (user: PublicUser | null) => void): string {
  if (err instanceof ApiError && err.status === 401) onUserChange(null)
  return errorMessage(err)
}

// ---------------------------------------------------------------------------

function ProfileCard({ user, onUserChange }: { user: PublicUser; onUserChange: AccountPanelProps['onUserChange'] }) {
  const [country, setCountry] = useState(user.country)
  const [status, setStatus] = useState<{ kind: 'saved' | 'error'; message: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const code = country.trim().toUpperCase()
  const hint = countryName(code)
  const changed = code !== user.country

  async function onSave(e: FormEvent) {
    e.preventDefault()
    const problem = countryError(code)
    if (problem) {
      setStatus({ kind: 'error', message: problem })
      return
    }
    setBusy(true)
    setStatus(null)
    try {
      const updated = await updateAccount({ country: code })
      onUserChange(updated)
      setCountry(updated.country)
      setStatus({ kind: 'saved', message: 'Country updated.' })
    } catch (err) {
      setStatus({ kind: 'error', message: handleError(err, onUserChange) })
    } finally {
      setBusy(false)
    }
  }

  async function onSignOut() {
    try {
      await logout()
    } finally {
      onUserChange(null) // signed out locally even if the request failed
    }
  }

  return (
    <section className="card">
      <div className="profile__head">
        <div className="profile__avatar" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </div>
        <div className="profile__who">
          <h2>{user.username}</h2>
          <p className="muted">
            {flag(user.country)} {countryName(user.country) ?? user.country} · Joined{' '}
            {new Date(user.dateJoined).toLocaleDateString(undefined, { dateStyle: 'medium' })}
          </p>
        </div>
        <button type="button" className="btn" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <form className="profile__country" onSubmit={onSave}>
        <label className="form-field">
          <span>Country</span>
          <div className="profile__country-row">
            <input
              type="text"
              value={country}
              maxLength={2}
              autoCapitalize="characters"
              disabled={busy}
              onChange={(e) => {
                setCountry(e.target.value.toUpperCase())
                setStatus(null)
              }}
            />
            <button type="submit" className="btn btn--primary" disabled={busy || !changed}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
          <small>{hint ? `${flag(code)} ${hint}` : 'ISO 2-letter code'}</small>
        </label>
        {status && (
          <p className={status.kind === 'saved' ? 'profile__saved' : 'profile__error'} role="status">
            {status.message}
          </p>
        )}
      </form>
    </section>
  )
}

// ---------------------------------------------------------------------------

function GamesCard({
  onUserChange,
  gamesVersion,
}: {
  onUserChange: AccountPanelProps['onUserChange']
  gamesVersion: number
}) {
  const [games, setGames] = useState<AccountGame[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  const [confirmingAll, setConfirmingAll] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchMyGames(controller.signal)
      .then((list) => {
        setGames(list)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(handleError(err, onUserChange))
      })
    return () => controller.abort()
  }, [gamesVersion, onUserChange])

  async function onDelete(id: number) {
    setBusy(true)
    setError(null)
    try {
      await deleteMyGame(id)
      setGames((list) => list?.filter((g) => g.id !== id) ?? null)
    } catch (err) {
      setError(handleError(err, onUserChange))
    } finally {
      setBusy(false)
      setConfirmingId(null)
    }
  }

  async function onDeleteAll() {
    setBusy(true)
    setError(null)
    try {
      await deleteAllMyGames()
      setGames([])
    } catch (err) {
      setError(handleError(err, onUserChange))
    } finally {
      setBusy(false)
      setConfirmingAll(false)
    }
  }

  const wins = games?.filter((g) => g.result === 'win').length ?? 0

  return (
    <section className="card">
      <div className="games__head">
        <div>
          <h2>Your games</h2>
          {games && (
            <p className="muted">
              {games.length} game{games.length === 1 ? '' : 's'} · {wins} win{wins === 1 ? '' : 's'}
            </p>
          )}
        </div>
        {games && games.length > 0 && (
          <div className="games__bulk">
            {confirmingAll ? (
              <>
                <span>Delete all {games.length}?</span>
                <button type="button" className="btn" disabled={busy} onClick={() => setConfirmingAll(false)}>
                  Cancel
                </button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={onDeleteAll}>
                  Delete all
                </button>
              </>
            ) : (
              <button type="button" className="btn" disabled={busy} onClick={() => setConfirmingAll(true)}>
                Delete all…
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="notice notice--error" role="alert">
          {error}
        </div>
      )}

      {games === null && !error && <p className="muted">Loading…</p>}
      {games?.length === 0 && <p className="muted">No games yet. Finish a game and submit your score.</p>}

      {games && games.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Played</th>
                <th scope="col">Difficulty</th>
                <th scope="col">Result</th>
                <th scope="col" className="num">
                  Duration
                </th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td>{new Date(g.endedAt).toLocaleString()}</td>
                  <td>{DIFFICULTIES[g.difficulty]?.label ?? g.difficulty}</td>
                  <td>
                    <span className={`badge badge--${g.result}`}>{g.result === 'win' ? 'Win' : 'Loss'}</span>
                  </td>
                  <td className="num">{(g.durationMs / 1000).toFixed(3)}s</td>
                  <td className="games__actions">
                    {confirmingId === g.id ? (
                      <>
                        <button type="button" className="btn btn--small" disabled={busy} onClick={() => setConfirmingId(null)}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn--small btn--danger"
                          disabled={busy}
                          onClick={() => onDelete(g.id)}
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--small"
                        disabled={busy}
                        aria-label={`Delete game played ${new Date(g.endedAt).toLocaleString()}`}
                        onClick={() => setConfirmingId(g.id)}
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------

function SecurityCard({ user, onUserChange }: { user: PublicUser; onUserChange: AccountPanelProps['onUserChange'] }) {
  return (
    <section className="card">
      <h2>Security</h2>
      <ChangePasswordForm user={user} onUserChange={onUserChange} />
      <DeleteAccountForm user={user} onUserChange={onUserChange} />
    </section>
  )
}

function ChangePasswordForm({ user, onUserChange }: { user: PublicUser; onUserChange: AccountPanelProps['onUserChange'] }) {
  const id = useId()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ kind: 'saved' | 'error'; message: string } | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const problem =
      (!current && 'Enter your current password.') ||
      passwordError(next) ||
      (next !== confirm && 'The new passwords don’t match.') ||
      (next === current && 'New password must be different.') ||
      null
    if (problem) {
      setStatus({ kind: 'error', message: problem })
      return
    }
    setBusy(true)
    setStatus(null)
    try {
      await changePassword({ currentPassword: current, newPassword: next })
      setCurrent('')
      setNext('')
      setConfirm('')
      setStatus({ kind: 'saved', message: 'Password changed. You were signed out on your other devices.' })
    } catch (err) {
      setStatus({ kind: 'error', message: handleError(err, onUserChange) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="security__section" onSubmit={onSubmit} noValidate>
      <h3>Change password</h3>
      {/* Lets password managers associate the new password with this account. */}
      <input type="text" autoComplete="username" value={user.username} hidden readOnly />
      <div className="security__grid">
        <label className="form-field" htmlFor={`${id}-current`}>
          <span>Current password</span>
          <input
            id={`${id}-current`}
            type="password"
            autoComplete="current-password"
            maxLength={PASSWORD_MAX_LENGTH}
            value={current}
            disabled={busy}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className="form-field" htmlFor={`${id}-new`}>
          <span>New password</span>
          <input
            id={`${id}-new`}
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            value={next}
            disabled={busy}
            onChange={(e) => setNext(e.target.value)}
          />
          <small>At least {PASSWORD_MIN_LENGTH} characters</small>
        </label>
        <label className="form-field" htmlFor={`${id}-confirm`}>
          <span>Confirm new password</span>
          <input
            id={`${id}-confirm`}
            type="password"
            autoComplete="new-password"
            maxLength={PASSWORD_MAX_LENGTH}
            value={confirm}
            disabled={busy}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
      </div>
      {status && (
        <p className={status.kind === 'saved' ? 'profile__saved' : 'profile__error'} role="status">
          {status.message}
        </p>
      )}
      <div className="security__actions">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Changing…' : 'Change password'}
        </button>
      </div>
    </form>
  )
}

function DeleteAccountForm({ user, onUserChange }: { user: PublicUser; onUserChange: AccountPanelProps['onUserChange'] }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!password) {
      setError('Enter your password to confirm.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await deleteAccount({ password })
      onUserChange(null)
    } catch (err) {
      setError(handleError(err, onUserChange))
      setBusy(false)
    }
  }

  function cancel() {
    setOpen(false)
    setPassword('')
    setError(null)
  }

  return (
    <div className="security__section security__danger">
      <h3>Delete account</h3>
      <p className="muted">
        Permanently deletes <strong>{user.username}</strong> and every game saved to it. This can’t be undone.
      </p>
      {open ? (
        <form onSubmit={onSubmit} noValidate>
          <input type="text" autoComplete="username" value={user.username} hidden readOnly />
          <label className="form-field" htmlFor={`${id}-password`}>
            <span>Enter your password to confirm</span>
            <input
              id={`${id}-password`}
              type="password"
              autoComplete="current-password"
              maxLength={PASSWORD_MAX_LENGTH}
              value={password}
              disabled={busy}
              autoFocus
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p className="profile__error" role="alert">
              {error}
            </p>
          )}
          <div className="security__actions">
            <button type="button" className="btn" disabled={busy} onClick={cancel}>
              Cancel
            </button>
            <button type="submit" className="btn btn--danger" disabled={busy}>
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
          </div>
        </form>
      ) : (
        <div className="security__actions">
          <button type="button" className="btn btn--danger-outline" onClick={() => setOpen(true)}>
            Delete account…
          </button>
        </div>
      )}
    </div>
  )
}
