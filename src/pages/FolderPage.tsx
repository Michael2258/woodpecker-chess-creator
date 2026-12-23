import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { CreateSetCard } from '../components/CreateSetCard'
import { SetGrid } from '../components/SetGrid'
import type { Folder } from '../model/types'
import { repo } from '../repo'
import { navigate, paths } from '../router'
import { loadLibrary } from './library'

export function FolderPage({ folderId }: { folderId: string }) {
  const library = useLiveQuery(loadLibrary)
  const [renaming, setRenaming] = useState(false)

  if (library === undefined) return <p className="muted">Loading…</p>
  const folder = library.folders.find((f) => f.id === folderId)
  if (!folder) {
    return (
      <section className="card">
        <h2>Folder not found</h2>
        <p>
          It may have been deleted. <a href={paths.home()}>Back to your sets</a>
        </p>
      </section>
    )
  }
  const sets = library.sets.filter((s) => s.folderId === folder.id)

  async function remove(f: Folder) {
    const kept = sets.length ? ' Its sets are kept and move back to your main list.' : ''
    if (!confirm(`Delete the folder "${f.name}"?${kept}`)) return
    await repo.deleteFolder(f.id)
    navigate(paths.home())
  }

  return (
    <>
      <nav className="crumbs">
        <a href={paths.home()}>← Your sets</a>
      </nav>

      <section className="card">
        {renaming ? (
          <RenameForm folder={folder} onDone={() => setRenaming(false)} />
        ) : (
          <div className="set-head">
            <div>
              <h2 className="set-title">{folder.name}</h2>
              <p className="muted small">
                {sets.length} {sets.length === 1 ? 'set' : 'sets'}
              </p>
            </div>
            <div className="row wrap">
              <button className="secondary" onClick={() => setRenaming(true)}>
                Rename
              </button>
              <button className="ghost danger" onClick={() => void remove(folder)}>
                Delete folder
              </button>
            </div>
          </div>
        )}
      </section>

      {sets.length === 0 ? (
        <p className="muted">
          This folder is empty. Create a set below, or move one here with the Folder menu on any set.
        </p>
      ) : (
        <SetGrid sets={sets} folders={library.folders} />
      )}

      <CreateSetCard folderId={folder.id} />
    </>
  )
}

function RenameForm({ folder, onDone }: { folder: Folder; onDone: () => void }) {
  const [name, setName] = useState(folder.name)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    try {
      await repo.renameFolder(folder.id, name)
      onDone()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <form className="stack" onSubmit={save}>
      <label>
        Folder name
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button type="submit">Save</button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
