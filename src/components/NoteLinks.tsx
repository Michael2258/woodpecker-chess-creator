import { findLinks, linkLabel } from '../model/links'

/** The web addresses written in a note, as links that open in a new tab. */
export function NoteLinks({ note }: { note: string }) {
  const links = findLinks(note)
  if (links.length === 0) return null
  return (
    <p className="note-links small">
      {links.map((url) => (
        <a key={url} href={url} target="_blank" rel="noreferrer">
          {linkLabel(url)} ↗
        </a>
      ))}
    </p>
  )
}
