import { useState } from 'react'
import { groupByTitle } from '../model/split'
import type { Puzzle, PuzzleSet } from '../model/types'
import { repo } from '../repo'
import { navigate, paths } from '../router'

/**
 * Splits a set whose puzzle titles look like "Slav Defense: 4...g6" into one
 * set per opening. Shows nothing for other sets.
 */
export function SplitSet({ set, puzzles, inFolder }: { set: PuzzleSet; puzzles: Puzzle[]; inFolder: boolean }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const groups = groupByTitle(puzzles)
  if (groups.length === 0) return null

  async function onSplit() {
    setBusy(true)
    setError(null)
    try {
      await repo.splitSet(set.id)
      navigate(inFolder && set.folderId ? paths.folder(set.folderId) : paths.home())
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        Split into {groups.length} sets
      </button>
    )
  }
  return (
    <div className="card stack import-preview">
      <div>
        <h3>Split into {groups.length} sets</h3>
        <p className="muted small">
          Puzzles are grouped by the start of their title. Notes and progress move with them, and "{set.name}" is
          replaced by the new sets{inFolder ? ' in the same folder' : ''}.
        </p>
      </div>
      <ol className="import-list">
        {groups.map((g) => (
          <li key={g.name}>
            <span className="puzzle-title">{g.name}</span>
            <span className="muted small">
              {g.puzzles.length} {g.puzzles.length === 1 ? 'puzzle' : 'puzzles'}
            </span>
          </li>
        ))}
      </ol>
      {error && <p className="error">{error}</p>}
      <div className="row wrap">
        <button type="button" onClick={() => void onSplit()} disabled={busy}>
          Split set
        </button>
        <button type="button" className="ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  )
}
