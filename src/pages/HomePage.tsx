import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { BackupCard } from '../components/BackupCard'
import { CreateSetCard } from '../components/CreateSetCard'
import { SetGrid } from '../components/SetGrid'
import { SyncCard } from '../components/SyncCard'
import { repo } from '../repo'
import { paths } from '../router'
import { loadLibrary } from './library'

export function HomePage() {
  const library = useLiveQuery(loadLibrary)
  return (
    <>
      <CreateSetCard />
      {library === undefined ? <p className="muted">Loading…</p> : <Library {...library} />}
      <SyncCard />
      <BackupCard />
    </>
  )
}

function Library({ folders, sets }: Awaited<ReturnType<typeof loadLibrary>>) {
  const [adding, setAdding] = useState(false)
  // A set whose folder was deleted on another device shows up here again.
  const loose = sets.filter((s) => !folders.some((f) => f.id === s.folderId))

  return (
    <>
      <div className="row spread section-title">
        <h2>Folders</h2>
        {!adding && (
          <button className="secondary" onClick={() => setAdding(true)}>
            New folder
          </button>
        )}
      </div>
      {adding && <NewFolderForm onDone={() => setAdding(false)} />}
      {folders.length === 0
        ? !adding && <p className="muted">No folders yet. Use them to group your sets.</p>
        : (
          <ul className="set-grid">
            {folders.map((f) => {
              const count = sets.filter((s) => s.folderId === f.id).length
              return (
                <li key={f.id} className="set-card folder-card">
                  <a className="set-link" href={paths.folder(f.id)}>
                    <span className="set-name">
                      <FolderIcon /> {f.name}
                    </span>
                    <span className="muted small">
                      {count} {count === 1 ? 'set' : 'sets'}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        )}

      <h2 className="section-title">{folders.length ? 'Sets not in a folder' : 'Your sets'}</h2>
      {sets.length === 0 ? (
        <p className="muted">No sets yet. Create one above to get started.</p>
      ) : loose.length === 0 ? (
        <p className="muted">All your sets are in folders.</p>
      ) : (
        <SetGrid sets={loose} folders={folders} />
      )}
    </>
  )
}

function NewFolderForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    try {
      await repo.createFolder(name)
      onDone()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <form className="stack" onSubmit={onCreate}>
      <div className="inline-fields">
        <input
          type="text"
          placeholder="Folder name, e.g. Openings"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="New folder name"
          autoFocus
        />
        <button type="submit">Create folder</button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function FolderIcon() {
  return (
    <svg className="folder-icon" viewBox="0 0 20 16" aria-hidden="true">
      <path d="M2 1h5.5l2 2.5H18a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z" />
    </svg>
  )
}
