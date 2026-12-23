import { useState, type FormEvent } from 'react'
import { repo } from '../repo'
import { navigate, paths } from '../router'
import { MarkdownImport } from './MarkdownImport'

/** Creates an empty set, or one from a .md file, optionally inside a folder. */
export function CreateSetCard({ folderId }: { folderId?: string }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    try {
      const set = await repo.createSet(name, '', folderId)
      setName('')
      setError(null)
      navigate(paths.set(set.id))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <section className="card">
      <h2>{folderId ? 'Create a set in this folder' : 'Create a set'}</h2>
      <form className="inline" onSubmit={onCreate}>
        <input
          type="text"
          placeholder="Set name, e.g. Simple exercises 1–50"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="New set name"
        />
        <button type="submit">Create set</button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="import-block">
        <MarkdownImport target={{ kind: 'newSet', folderId }} label="Or import a set from a .md file" />
      </div>
    </section>
  )
}
