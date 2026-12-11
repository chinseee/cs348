import { useId, useState, type FormEvent } from 'react'
import { login, register } from '../api/account'
import { errorMessage } from '../api/client'
import { countryName, flag } from '../lib/countries'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  countryError,
  passwordError,
  usernameError,
  type PublicUser,
} from '../shared/account'

type Mode = 'login' | 'register'

interface AuthFormProps {
  onAuthenticated: (user: PublicUser) => void
}

/** Sign-in / create-account form. Used on the Account tab and in the submit-score dialog. */
export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const id = useId()
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [country, setCountry] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const registering = mode === 'register'
  const countryCode = country.trim().toUpperCase()
  const countryHint = countryName(countryCode)

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (registering) {
      const problem = usernameError(username) ?? passwordError(password) ?? countryError(countryCode)
      if (problem) {
        setError(problem)
        return
      }
    }
    setBusy(true)
    setError(null)
    try {
      const user = registering
        ? await register({ username: username.trim(), password, country: countryCode })
        : await login({ username: username.trim(), password })
      onAuthenticated(user)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <div className="auth-form__modes" role="tablist" aria-label="Account action">
        <button type="button" role="tab" aria-selected={!registering} onClick={() => switchMode('login')}>
          Sign in
        </button>
        <button type="button" role="tab" aria-selected={registering} onClick={() => switchMode('register')}>
          Create account
        </button>
      </div>

      <label className="form-field" htmlFor={`${id}-username`}>
        <span>Username</span>
        <input
          id={`${id}-username`}
          type="text"
          value={username}
          minLength={registering ? USERNAME_MIN_LENGTH : undefined}
          maxLength={USERNAME_MAX_LENGTH}
          autoComplete="username"
          autoFocus
          disabled={busy}
          onChange={(e) => setUsername(e.target.value)}
        />
        {registering && (
          <small>
            {USERNAME_MIN_LENGTH}–{USERNAME_MAX_LENGTH} characters
          </small>
        )}
      </label>

      <label className="form-field" htmlFor={`${id}-password`}>
        <span>Password</span>
        <input
          id={`${id}-password`}
          type="password"
          value={password}
          minLength={registering ? PASSWORD_MIN_LENGTH : undefined}
          maxLength={PASSWORD_MAX_LENGTH}
          autoComplete={registering ? 'new-password' : 'current-password'}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />
        {registering && <small>At least {PASSWORD_MIN_LENGTH} characters</small>}
      </label>

      {registering && (
        <label className="form-field" htmlFor={`${id}-country`}>
          <span>Country</span>
          <input
            id={`${id}-country`}
            type="text"
            value={country}
            maxLength={2}
            placeholder="e.g. US"
            autoCapitalize="characters"
            autoComplete="country"
            disabled={busy}
            onChange={(e) => setCountry(e.target.value.toUpperCase())}
          />
          <small>{countryHint ? `${flag(countryCode)} ${countryHint}` : 'ISO 2-letter code'}</small>
        </label>
      )}

      {error && (
        <div className="notice notice--error" role="alert">
          {error}
        </div>
      )}

      <button type="submit" className="btn btn--primary auth-form__submit" disabled={busy}>
        {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
      </button>
    </form>
  )
}
