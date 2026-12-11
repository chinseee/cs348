import { useEffect, useState } from 'react'
import { fetchCurrentUser } from './api/account'
import { AccountPanel } from './components/AccountPanel'
import { Minesweeper } from './components/Minesweeper'
import { ResultsSearch } from './components/ResultsSearch'
import { SubmitScoreDialog } from './components/SubmitScoreDialog'
import type { GameResult } from './game/minesweeper'
import type { PublicUser } from './shared/account'
import './App.css'

type Tab = 'play' | 'scores' | 'account'

const TABS: { id: Tab; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'scores', label: 'Scores' },
  { id: 'account', label: 'Account' },
]

function App() {
  const [tab, setTab] = useState<Tab>('play')
  const [finishedGame, setFinishedGame] = useState<GameResult | null>(null)
  const [user, setUser] = useState<PublicUser | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [gamesVersion, setGamesVersion] = useState(0)

  // Restore the signed-in user from the session cookie.
  useEffect(() => {
    fetchCurrentUser()
      .then(setUser)
      .catch(() => setUser(null)) // API down: behave as signed out
      .finally(() => setAuthChecked(true))
  }, [])

  return (
    <main className="app">
      <header className="app__header">
        <h1>Minesweeper</h1>
        <nav className="tabs" role="tablist" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.id === 'account' && user ? user.username : t.label}
            </button>
          ))}
        </nav>
      </header>

      {/* All stay mounted so switching tabs doesn't lose a game in progress or search results. */}
      <section className="app__panel" role="tabpanel" hidden={tab !== 'play'}>
        <Minesweeper onGameEnd={setFinishedGame} />
      </section>
      <section className="app__panel" role="tabpanel" hidden={tab !== 'scores'}>
        <ResultsSearch />
      </section>
      <section className="app__panel" role="tabpanel" hidden={tab !== 'account'}>
        {authChecked && <AccountPanel user={user} onUserChange={setUser} gamesVersion={gamesVersion} />}
      </section>

      {finishedGame && (
        <SubmitScoreDialog
          // New key per game so the dialog's state resets for each result.
          key={finishedGame.finishedAt}
          result={finishedGame}
          user={user}
          onUserChange={setUser}
          onSubmitted={() => setGamesVersion((v) => v + 1)}
          onClose={() => setFinishedGame(null)}
        />
      )}
    </main>
  )
}

export default App
