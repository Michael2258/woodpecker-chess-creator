import type { Folder, PuzzleSet } from '../model/types'
import { repo } from '../repo'

const NEW = 'new'

/** Shows which folder a set is in, and moves it to another (or a new) one. */
export function FolderSelect({ set, folders }: { set: PuzzleSet; folders: Folder[] }) {
  const current = folders.some((f) => f.id === set.folderId) ? set.folderId! : ''

  async function onChange(value: string) {
    try {
      if (value !== NEW) {
        await repo.moveSet(set.id, value || null)
        return
      }
      const name = prompt('Name of the new folder')
      if (name === null) return
      const folder = await repo.createFolder(name)
      await repo.moveSet(set.id, folder.id)
    } catch (err) {
      alert((err as Error).message)
    }
  }

  return (
    <label className="folder-select small">
      <span className="muted">Folder</span>
      <select value={current} onChange={(e) => void onChange(e.target.value)} aria-label={`Folder for ${set.name}`}>
        <option value="">No folder</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
        <option value={NEW}>New folder…</option>
      </select>
    </label>
  )
}
