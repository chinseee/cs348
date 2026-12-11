import { memo } from 'react'
import type { CellView } from '../game/minesweeper'

interface CellProps {
  index: number
  kind: CellView['kind']
  n: number
  disabled: boolean
  onReveal: (index: number) => void
  onFlag: (index: number) => void
}

const GLYPH: Partial<Record<CellView['kind'], string>> = {
  flag: '🚩',
  wrongFlag: '❌',
  mine: '💣',
  exploded: '💥',
}

function label(kind: CellView['kind'], n: number): string {
  switch (kind) {
    case 'hidden':
      return 'Hidden'
    case 'flag':
      return 'Flagged'
    case 'wrongFlag':
      return 'Wrong flag'
    case 'mine':
      return 'Mine'
    case 'exploded':
      return 'Exploded mine'
    case 'open':
      return n === 0 ? 'Empty' : `${n}`
  }
}

function CellImpl({ index, kind, n, disabled, onReveal, onFlag }: CellProps) {
  const open = kind === 'open' || kind === 'exploded' || kind === 'mine' || kind === 'wrongFlag'
  return (
    <button
      type="button"
      role="gridcell"
      className={`cell ${open ? 'cell--open' : 'cell--hidden'} cell--${kind}${kind === 'open' && n ? ` n${n}` : ''}`}
      aria-label={label(kind, n)}
      disabled={disabled}
      onClick={() => onReveal(index)}
      onContextMenu={(e) => {
        e.preventDefault()
        onFlag(index)
      }}
      onKeyDown={(e) => {
        if (e.key === 'f' || e.key === 'F') {
          e.preventDefault()
          onFlag(index)
        }
      }}
    >
      {kind === 'open' ? (n > 0 ? n : '') : (GLYPH[kind] ?? '')}
    </button>
  )
}

export const Cell = memo(CellImpl)
