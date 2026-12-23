import type { Cycle, Id, Puzzle } from './types'

export interface PuzzleGroup {
  name: string
  puzzles: Puzzle[]
}

/**
 * Groups puzzles by the part of their title before the colon, e.g.
 * "Slav Defense: 4...g6" goes in "Slav Defense". Groups and puzzles keep the
 * set's order. Empty unless every puzzle has such a title and there are at
 * least two groups, so sets that aren't organised this way can't be split.
 */
export function groupByTitle(puzzles: Puzzle[]): PuzzleGroup[] {
  const groups = new Map<string, Puzzle[]>()
  for (const p of puzzles) {
    const name = p.title.match(/^(.+?):\s+\S/)?.[1].trim()
    if (!name) return []
    groups.set(name, [...(groups.get(name) ?? []), p])
  }
  return groups.size < 2 ? [] : [...groups].map(([name, list]) => ({ name, puzzles: list }))
}

/**
 * The training history of one group: each cycle that touched it, holding only
 * the group's attempts. A cycle is complete once the whole group was
 * attempted, even if the full set's cycle was still going.
 */
export function splitCycles(cycles: Cycle[], puzzles: Puzzle[], setId: Id, newId: () => Id): Cycle[] {
  const ids = new Set(puzzles.map((p) => p.id))
  return [...cycles]
    .sort((a, b) => a.number - b.number)
    .map((c) => ({ cycle: c, attempts: c.attempts.filter((a) => ids.has(a.puzzleId)) }))
    .filter(({ attempts }) => attempts.length > 0)
    .map(({ cycle, attempts }, i) => ({
      id: newId(),
      setId,
      number: i + 1,
      startedAt: Math.min(...attempts.map((a) => a.attemptedAt - a.timeMs)),
      completedAt:
        cycle.completedAt !== null || attempts.length >= ids.size
          ? Math.max(...attempts.map((a) => a.attemptedAt))
          : null,
      attempts,
    }))
}
