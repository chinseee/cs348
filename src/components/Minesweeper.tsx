import { useCallback, useEffect, useReducer, useState } from 'react'
import {
  DIFFICULTIES,
  cellView,
  createGame,
  gameReducer,
  type DifficultyKey,
  type GameResult,
} from '../game/minesweeper'
import { Cell } from './Cell'
import './Minesweeper.css'

interface MinesweeperProps {
  /** Called once when a game is won or lost; hook score submission in here. */
  onGameEnd?: (result: GameResult) => void
}

function pad3(n: number): string {
  const clamped = Math.max(-99, Math.min(999, n))
  return clamped < 0 ? `-${String(-clamped).padStart(2, '0')}` : String(clamped).padStart(3, '0')
}

function formatTime(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`
}

export function Minesweeper({ onGameEnd }: MinesweeperProps) {
  const [state, dispatch] = useReducer(gameReducer, DIFFICULTIES.beginner, createGame)
  const [flagMode, setFlagMode] = useState(false)
  const [pressing, setPressing] = useState(false)
  const [now, setNow] = useState(0)

  const { difficulty, status, startedAt, endedAt } = state
  const over = status === 'won' || status === 'lost'

  // Tick the clock while playing.
  useEffect(() => {
    if (status !== 'playing') return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [status])

  // Report the result once per finished game.
  useEffect(() => {
    if (!over || startedAt === null || endedAt === null) return
    onGameEnd?.({
      difficulty: difficulty.key,
      won: status === 'won',
      timeMs: endedAt - startedAt,
      finishedAt: endedAt,
    })
    // Only fire on transition to a finished game, not when the callback identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, endedAt])

  const elapsedMs =
    startedAt === null ? 0 : endedAt !== null ? endedAt - startedAt : Math.max(0, now - startedAt)

  const flag = useCallback((index: number) => dispatch({ type: 'toggleFlag', index }), [])
  const reveal = useCallback(
    (index: number) => {
      if (flagMode) {
        dispatch({ type: 'toggleFlag', index })
        return
      }
      dispatch({
        type: 'reveal',
        index,
        now: Date.now(),
        seed: Math.floor(Math.random() * 2 ** 32),
      })
    },
    [flagMode],
  )

  const reset = (key: DifficultyKey = difficulty.key) =>
    dispatch({ type: 'reset', difficulty: DIFFICULTIES[key] })

  const face = status === 'won' ? '😎' : status === 'lost' ? '😵' : pressing ? '😮' : '🙂'

  return (
    <div className="minesweeper">
      <div className="toolbar">
        <div className="difficulty" role="radiogroup" aria-label="Difficulty">
          {Object.values(DIFFICULTIES).map((d) => (
            <button
              key={d.key}
              type="button"
              role="radio"
              aria-checked={d.key === difficulty.key}
              className={d.key === difficulty.key ? 'chip chip--active' : 'chip'}
              onClick={() => reset(d.key)}
            >
              {d.label}
              <span className="chip__meta">
                {d.cols}×{d.rows} · {d.mines}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={flagMode ? 'chip chip--active' : 'chip'}
          aria-pressed={flagMode}
          onClick={() => setFlagMode((f) => !f)}
          title="When on, clicking a cell places a flag (handy on touch screens)"
        >
          🚩 Flag mode
        </button>
      </div>

      <div className="panel">
        <div className="hud">
          <div className="lcd" aria-label="Mines remaining">
            {pad3(difficulty.mines - state.flags)}
          </div>
          <button type="button" className="face" onClick={() => reset()} aria-label="New game">
            {face}
          </button>
          <div className="lcd" aria-label="Time">
            {pad3(Math.floor(elapsedMs / 1000))}
          </div>
        </div>

        <div className="board-scroll">
          <div
            className="board"
            role="grid"
            aria-label={`${difficulty.label} board`}
            style={{ gridTemplateColumns: `repeat(${difficulty.cols}, var(--cell))` }}
            onPointerDown={(e) => !over && e.button === 0 && setPressing(true)}
            onPointerUp={() => setPressing(false)}
            onPointerLeave={() => setPressing(false)}
          >
            {state.board.map((_, i) => {
              const view = cellView(state, i)
              return (
                <Cell
                  key={i}
                  index={i}
                  kind={view.kind}
                  n={view.kind === 'open' ? view.n : 0}
                  disabled={over}
                  onReveal={reveal}
                  onFlag={flag}
                />
              )
            })}
          </div>
        </div>
      </div>

      <p className={`status status--${status}`} role="status">
        {status === 'ready' && 'Click any cell to start. Right-click (or press F) to flag.'}
        {status === 'playing' && 'Click a satisfied number to clear its neighbors.'}
        {status === 'won' && `You cleared the board in ${formatTime(elapsedMs)}!`}
        {status === 'lost' && 'Boom. Click the face to try again.'}
      </p>
    </div>
  )
}
