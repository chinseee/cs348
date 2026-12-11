// Pure Minesweeper game logic. No React here, so it can be unit-tested and
// reused (e.g. server-side score validation later).

export type DifficultyKey = 'beginner' | 'intermediate' | 'expert'

export interface Difficulty {
  key: DifficultyKey
  label: string
  rows: number
  cols: number
  mines: number
}

export const DIFFICULTIES: Record<DifficultyKey, Difficulty> = {
  beginner: { key: 'beginner', label: 'Beginner', rows: 9, cols: 9, mines: 10 },
  intermediate: { key: 'intermediate', label: 'Intermediate', rows: 16, cols: 16, mines: 40 },
  expert: { key: 'expert', label: 'Expert', rows: 16, cols: 30, mines: 99 },
}

export type CellState = 'hidden' | 'revealed' | 'flagged'

export interface Cell {
  mine: boolean
  adjacent: number
  state: CellState
}

export type GameStatus = 'ready' | 'playing' | 'won' | 'lost'

export interface GameState {
  difficulty: Difficulty
  board: Cell[] // row-major, length rows * cols
  status: GameStatus
  flags: number
  revealed: number
  explodedIndex: number | null
  startedAt: number | null
  endedAt: number | null
}

/** What gets reported when a game ends; this is the shape we'll submit as a score. */
export interface GameResult {
  difficulty: DifficultyKey
  won: boolean
  timeMs: number
  finishedAt: number
}

export type GameAction =
  | { type: 'reveal'; index: number; now: number; seed: number }
  | { type: 'toggleFlag'; index: number }
  | { type: 'reset'; difficulty: Difficulty }

export function createGame(difficulty: Difficulty): GameState {
  return {
    difficulty,
    board: Array.from({ length: difficulty.rows * difficulty.cols }, () => ({
      mine: false,
      adjacent: 0,
      state: 'hidden' as const,
    })),
    status: 'ready',
    flags: 0,
    revealed: 0,
    explodedIndex: null,
    startedAt: null,
    endedAt: null,
  }
}

export function neighbors(index: number, rows: number, cols: number): number[] {
  const r = Math.floor(index / cols)
  const c = index % cols
  const out: number[] = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const nr = r + dr
      const nc = c + dc
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push(nr * cols + nc)
    }
  }
  return out
}

/** Small seeded PRNG so the reducer stays pure (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Picks mine positions, guaranteeing the first-clicked cell is safe. When the
 * board has room, its neighbors are kept clear too so the first click opens an area.
 */
export function generateMines(difficulty: Difficulty, safeIndex: number, seed: number): number[] {
  const { rows, cols, mines } = difficulty
  const total = rows * cols
  const safe = new Set([safeIndex])
  const zone = neighbors(safeIndex, rows, cols)
  if (total - (zone.length + 1) >= mines) zone.forEach((i) => safe.add(i))

  const candidates: number[] = []
  for (let i = 0; i < total; i++) if (!safe.has(i)) candidates.push(i)

  const random = mulberry32(seed)
  const count = Math.min(mines, candidates.length)
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (candidates.length - i))
    ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
  }
  return candidates.slice(0, count)
}

function layMines(state: GameState, mineIndices: number[]): Cell[] {
  const { rows, cols } = state.difficulty
  const board = state.board.map((cell) => ({ ...cell, mine: false, adjacent: 0 }))
  for (const m of mineIndices) board[m].mine = true
  for (const m of mineIndices) {
    for (const n of neighbors(m, rows, cols)) board[n].adjacent++
  }
  return board
}

/** Reveals cells (flood-filling through zeros). Mutates `board`, which must be a fresh copy. */
function openCells(
  board: Cell[],
  start: number[],
  rows: number,
  cols: number,
): { opened: number; exploded: number | null } {
  const stack = [...start]
  let opened = 0
  let exploded: number | null = null
  while (stack.length) {
    const i = stack.pop()!
    const cell = board[i]
    if (cell.state !== 'hidden') continue
    board[i] = { ...cell, state: 'revealed' }
    opened++
    if (cell.mine) {
      exploded ??= i
      continue
    }
    if (cell.adjacent === 0) stack.push(...neighbors(i, rows, cols))
  }
  return { opened, exploded }
}

function reveal(state: GameState, index: number, now: number, seed: number): GameState {
  if (state.status === 'won' || state.status === 'lost') return state
  const { rows, cols, mines } = state.difficulty
  const target = state.board[index]
  if (target.state === 'flagged') return state

  let base = state
  if (state.status === 'ready') {
    base = {
      ...state,
      board: layMines(state, generateMines(state.difficulty, index, seed)),
      status: 'playing',
      startedAt: now,
    }
  }

  let toOpen: number[]
  if (target.state === 'revealed') {
    // "Chord": clicking a satisfied number opens all its unflagged neighbors.
    const cell = base.board[index]
    if (cell.adjacent === 0) return state
    const around = neighbors(index, rows, cols)
    const flagged = around.filter((n) => base.board[n].state === 'flagged').length
    if (flagged !== cell.adjacent) return state
    toOpen = around.filter((n) => base.board[n].state === 'hidden')
    if (toOpen.length === 0) return state
  } else {
    toOpen = [index]
  }

  const board = base.board.slice()
  const { opened, exploded } = openCells(board, toOpen, rows, cols)
  const revealed = base.revealed + opened

  if (exploded !== null) {
    return { ...base, board, revealed, status: 'lost', explodedIndex: exploded, endedAt: now }
  }
  if (revealed === rows * cols - mines) {
    // Win: flag every remaining mine for the final display.
    const flaggedBoard = board.map((c) => (c.mine ? { ...c, state: 'flagged' as const } : c))
    return { ...base, board: flaggedBoard, revealed, flags: mines, status: 'won', endedAt: now }
  }
  return { ...base, board, revealed }
}

function toggleFlag(state: GameState, index: number): GameState {
  if (state.status === 'won' || state.status === 'lost') return state
  const cell = state.board[index]
  if (cell.state === 'revealed') return state
  const flagging = cell.state === 'hidden'
  const board = state.board.slice()
  board[index] = { ...cell, state: flagging ? 'flagged' : 'hidden' }
  return { ...state, board, flags: state.flags + (flagging ? 1 : -1) }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'reveal':
      return reveal(state, action.index, action.now, action.seed)
    case 'toggleFlag':
      return toggleFlag(state, action.index)
    case 'reset':
      return createGame(action.difficulty)
  }
}

/** How a cell should be drawn, derived from cell + game status. */
export type CellView =
  | { kind: 'hidden' }
  | { kind: 'flag' }
  | { kind: 'wrongFlag' }
  | { kind: 'mine' }
  | { kind: 'exploded' }
  | { kind: 'open'; n: number }

export function cellView(state: GameState, index: number): CellView {
  const cell = state.board[index]
  const over = state.status === 'lost'
  if (cell.state === 'flagged') return over && !cell.mine ? { kind: 'wrongFlag' } : { kind: 'flag' }
  if (cell.state === 'hidden') return over && cell.mine ? { kind: 'mine' } : { kind: 'hidden' }
  if (cell.mine) return index === state.explodedIndex ? { kind: 'exploded' } : { kind: 'mine' }
  return { kind: 'open', n: cell.adjacent }
}
