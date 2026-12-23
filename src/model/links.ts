/** Web addresses in a note, in order and without repeats. */
export function findLinks(text: string): string[] {
  const found = (text.match(/https?:\/\/[^\s<>"]+/g) ?? []).map((raw) => {
    // Punctuation after an address belongs to the sentence, not the link.
    let url = raw.replace(/[.,;:!?'\]]+$/, '')
    if (url.endsWith(')') && !url.includes('(')) url = url.replace(/[).,;:!?]+$/, '')
    return url
  })
  return [...new Set(found)].filter((url) => URL.canParse(url))
}

/** Short text for a link, e.g. "lichess.org/study/49gg0vXu". */
export function linkLabel(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
}
