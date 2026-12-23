import type { Folder, PuzzleSet } from '../model/types'
import { paths } from '../router'
import { FolderSelect } from './FolderSelect'

export type SetWithCount = PuzzleSet & { puzzleCount: number }

/** Cards for a list of sets, each with a control to move it to a folder. */
export function SetGrid({ sets, folders }: { sets: SetWithCount[]; folders: Folder[] }) {
  return (
    <ul className="set-grid">
      {sets.map((s) => (
        <li key={s.id} className="set-card">
          <a className="set-link" href={paths.set(s.id)}>
            <span className="set-name">{s.name}</span>
            {s.description && <span className="set-desc">{s.description}</span>}
            <span className="muted small">
              {s.puzzleCount} {s.puzzleCount === 1 ? 'puzzle' : 'puzzles'}
            </span>
          </a>
          <FolderSelect set={s} folders={folders} />
        </li>
      ))}
    </ul>
  )
}
