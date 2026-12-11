import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage } from '../api/client'
import { submitResult } from '../api/results'
import { DIFFICULTIES, type GameResult } from '../game/minesweeper'
import type { PublicUser } from '../shared/account'
import { AuthForm } from './AuthForm'
import './SubmitScoreDialog.css'

interface SubmitScoreDialogProps {
  result: GameResult
  user: PublicUser | null
  onUserChange: (user: PublicUser | null) => void
  onSubmitted: () => void
  onClose: () => void
}

type Phase = 'confirm' | 'submitting' | 'saved'

export function SubmitScoreDialog({ result, user, onUserChange, onSubmitted, onClose }: SubmitScoreDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [phase, setPhase] = useState<Phase>('confirm')
  const [error, setError] = useState<{ message: string; notImplemented?: boolean } | null>(null)

  // Open as a modal on mount: traps focus, dims the page, and Esc closes it.
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const close = () => dialogRef.current?.close() // fires the dialog's onClose → props.onClose

  async function onSubmit() {
    setPhase('submitting')
    setError(null)
    try {
      await submitResult({
        difficulty: result.difficulty,
        result: result.won ? 'win' : 'loss',
        durationMs: Math.round(result.timeMs),
        endedAt: result.finishedAt,
      })
      setPhase('saved')
      onSubmitted()
    } catch (err) {
      setPhase('confirm')
      if (err instanceof ApiError && err.status === 401) {
        onUserChange(null) // session expired: show the sign-in form again
        setError({ message: 'Your session expired. Please sign in again.' })
        return
      }
      setError({ message: errorMessage(err), notImplemented: err instanceof ApiError && err.status === 501 })
    }
  }

  const busy = phase === 'submitting'

  return (
    <dialog ref={dialogRef} className="submit-dialog" onClose={onClose} aria-labelledby="submit-dialog-title">
      <div className="submit-dialog__header">
        <span className="submit-dialog__icon" aria-hidden="true">
          {result.won ? '🏆' : '💥'}
        </span>
        <h2 id="submit-dialog-title">{result.won ? 'You won!' : 'Game over'}</h2>
      </div>

      <dl className="submit-dialog__summary">
        <div>
          <dt>Difficulty</dt>
          <dd>{DIFFICULTIES[result.difficulty].label}</dd>
        </div>
        <div>
          <dt>Result</dt>
          <dd className={result.won ? 'is-win' : 'is-loss'}>{result.won ? 'Win' : 'Loss'}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{(result.timeMs / 1000).toFixed(3)}s</dd>
        </div>
      </dl>

      {error && (
        <div className={error.notImplemented ? 'notice notice--info' : 'notice notice--error'} role="alert">
          {error.notImplemented ? (
            <>
              <strong>Submit query not written yet.</strong> Implement <code>submitResult()</code> in{' '}
              <code>server/queries/submitResult.ts</code>.
            </>
          ) : (
            error.message
          )}
        </div>
      )}

      {phase === 'saved' ? (
        <>
          <p className="submit-dialog__saved" role="status">
            ✓ Score saved to <strong>{user?.username}</strong>’s account.
          </p>
          <div className="submit-dialog__actions">
            <button type="button" className="btn btn--primary" onClick={close} autoFocus>
              Done
            </button>
          </div>
        </>
      ) : user ? (
        <>
          <p className="submit-dialog__prompt">
            Submit this score as <strong>{user.username}</strong>?
          </p>
          <div className="submit-dialog__actions">
            <button type="button" className="btn" onClick={close} disabled={busy}>
              No thanks
            </button>
            <button type="button" className="btn btn--primary" onClick={onSubmit} disabled={busy} autoFocus>
              {busy ? 'Submitting…' : 'Submit score'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="submit-dialog__prompt">Sign in or create an account to submit this score.</p>
          <AuthForm
            onAuthenticated={(u) => {
              setError(null)
              onUserChange(u)
            }}
          />
          <div className="submit-dialog__actions">
            <button type="button" className="btn" onClick={close}>
              No thanks
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
