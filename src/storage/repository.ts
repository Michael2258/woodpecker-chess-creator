import Dexie from 'dexie'
import { isFolder, type Attempt, type Cycle, type Folder, type Id, type Puzzle, type PuzzleSet } from '../model/types'
import { normalizeSolution } from '../chess/puzzle'
import { groupByTitle, splitCycles } from '../model/split'
import type { WoodpeckerDB } from './db'

const newId = (): Id => crypto.randomUUID()

export interface PuzzleInput {
  fen: string
  solution: string[]
  title?: string
  note?: string
  ticks?: string[]
}

/** All reads and writes go through here, so the UI never touches tables directly. */
export function createRepository(db: WoodpeckerDB, now: () => number = Date.now) {
  return {
    // ---- Folders ----
    /** All folders, by name. */
    async listFolders(): Promise<Folder[]> {
      const folders = (await db.sets.toArray()).filter(isFolder)
      return folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    },

    async createFolder(name: string): Promise<Folder> {
      const trimmed = name.trim()
      if (!trimmed) throw new Error('A folder needs a name.')
      return db.transaction('rw', db.sets, async () => {
        if (await this.findFolder(trimmed)) throw new Error(`You already have a folder called "${trimmed}".`)
        const t = now()
        const folder: Folder = { id: newId(), type: 'folder', name: trimmed, description: '', createdAt: t, updatedAt: t }
        await db.sets.add(folder)
        return folder
      })
    },

    /** The folder with this name, ignoring case, if there is one. */
    async findFolder(name: string): Promise<Folder | undefined> {
      const wanted = name.trim().toLowerCase()
      return (await this.listFolders()).find((f) => f.name.toLowerCase() === wanted)
    },

    async renameFolder(id: Id, name: string) {
      const trimmed = name.trim()
      if (!trimmed) throw new Error('A folder needs a name.')
      await db.transaction('rw', db.sets, async () => {
        const same = await this.findFolder(trimmed)
        if (same && same.id !== id) throw new Error(`You already have a folder called "${trimmed}".`)
        await db.sets.update(id, { name: trimmed, updatedAt: now() })
      })
    },

    /** Deletes only the folder. The sets in it are kept, outside any folder. */
    async deleteFolder(id: Id) {
      await db.transaction('rw', db.sets, async () => {
        const inside = (await this.listSets()).filter((s) => s.folderId === id)
        await Promise.all(inside.map((s) => this.moveSet(s.id, null)))
        await db.sets.delete(id)
      })
    },

    /** Puts a set in a folder, or takes it out of its folder with null. */
    async moveSet(setId: Id, folderId: Id | null) {
      const changes: Partial<PuzzleSet> = { folderId: folderId ?? undefined, updatedAt: now() }
      await db.sets.update(setId, changes)
    },

    // ---- Sets ----
    async listSets(): Promise<PuzzleSet[]> {
      const records = await db.sets.orderBy('updatedAt').reverse().toArray()
      return records.filter((r): r is PuzzleSet => !isFolder(r))
    },

    async getSet(id: Id): Promise<PuzzleSet | undefined> {
      const record = await db.sets.get(id)
      return record && !isFolder(record) ? record : undefined
    },

    async createSet(name: string, description = '', folderId?: Id): Promise<PuzzleSet> {
      const trimmed = name.trim()
      if (!trimmed) throw new Error('A set needs a name.')
      const t = now()
      const set: PuzzleSet = { id: newId(), name: trimmed, description, ...(folderId ? { folderId } : {}), createdAt: t, updatedAt: t }
      await db.sets.add(set)
      return set
    },

    async updateSet(id: Id, changes: Partial<Pick<PuzzleSet, 'name' | 'description'>>) {
      if (changes.name !== undefined && !changes.name.trim()) throw new Error('A set needs a name.')
      await db.sets.update(id, { ...changes, updatedAt: now() })
    },

    /** Deletes the set with all its puzzles and training history. */
    async deleteSet(id: Id) {
      await db.transaction('rw', db.sets, db.puzzles, db.cycles, async () => {
        await db.puzzles.where('setId').equals(id).delete()
        await db.cycles.where('setId').equals(id).delete()
        await db.sets.delete(id)
      })
    },

    /**
     * Replaces a set with one set per opening (see groupByTitle), in the same
     * folder. Puzzles move with their notes, and each new set gets its share
     * of the training history.
     */
    async splitSet(id: Id): Promise<PuzzleSet[]> {
      return db.transaction('rw', db.sets, db.puzzles, db.cycles, async () => {
        const original = await this.getSet(id)
        if (!original) throw new Error('Set not found.')
        const groups = groupByTitle(await this.listPuzzles(id))
        if (groups.length === 0) throw new Error('This set has no groups to split into.')
        const cycles = await this.listCycles(id)
        const t = now()
        const created: PuzzleSet[] = []
        for (const [i, group] of groups.entries()) {
          // Lists show the latest change first, so count down to keep the groups in order.
          const set: PuzzleSet = {
            id: newId(),
            name: group.name,
            description: original.description,
            ...(original.folderId ? { folderId: original.folderId } : {}),
            createdAt: t,
            updatedAt: t - i,
          }
          created.push(set)
          await db.sets.add(set)
          await db.puzzles.bulkPut(group.puzzles.map((p, order) => ({ ...p, setId: set.id, order, updatedAt: t })))
          await db.cycles.bulkAdd(splitCycles(cycles, group.puzzles, set.id, newId))
        }
        await db.cycles.where('setId').equals(id).delete()
        await db.sets.delete(id)
        return created
      })
    },

    // ---- Puzzles ----
    async listPuzzles(setId: Id): Promise<Puzzle[]> {
      return db.puzzles.where('[setId+order]').between([setId, Dexie.minKey], [setId, Dexie.maxKey]).toArray()
    },

    async addPuzzle(
      setId: Id,
      input: PuzzleInput,
    ): Promise<Puzzle> {
      const parsed = normalizeSolution(input.fen, input.solution)
      if (!parsed.ok) throw new Error(parsed.error)
      if (parsed.puzzle.solution.length === 0) throw new Error('A puzzle needs at least one solution move.')
      const t = now()
      return db.transaction('rw', db.sets, db.puzzles, async () => {
        const order = await db.puzzles.where('setId').equals(setId).count()
        const puzzle: Puzzle = {
          id: newId(),
          setId,
          order,
          title: input.title?.trim() ?? '',
          fen: parsed.puzzle.fen,
          solution: parsed.puzzle.solution,
          note: input.note ?? '',
          ...(input.ticks?.length ? { ticks: input.ticks } : {}),
          createdAt: t,
          updatedAt: t,
        }
        await db.puzzles.add(puzzle)
        await db.sets.update(setId, { updatedAt: t })
        return puzzle
      })
    },

    /**
     * Adds several puzzles to the end of a set in one go. Every puzzle is
     * checked first, so nothing is added if any of them is invalid.
     */
    async addPuzzles(
      setId: Id,
      inputs: PuzzleInput[],
    ): Promise<Puzzle[]> {
      const checked = inputs.map((input, i) => {
        const parsed = normalizeSolution(input.fen, input.solution)
        const label = input.title?.trim() || `Puzzle ${i + 1}`
        if (!parsed.ok) throw new Error(`${label}: ${parsed.error}`)
        if (parsed.puzzle.solution.length === 0) throw new Error(`${label}: a puzzle needs at least one solution move.`)
        return { input, parsed: parsed.puzzle }
      })
      const t = now()
      return db.transaction('rw', db.sets, db.puzzles, async () => {
        const start = await db.puzzles.where('setId').equals(setId).count()
        const puzzles: Puzzle[] = checked.map(({ input, parsed }, i) => ({
          id: newId(),
          setId,
          order: start + i,
          title: input.title?.trim() ?? '',
          fen: parsed.fen,
          solution: parsed.solution,
          note: input.note ?? '',
          ...(input.ticks?.length ? { ticks: input.ticks } : {}),
          createdAt: t,
          updatedAt: t,
        }))
        await db.puzzles.bulkAdd(puzzles)
        await db.sets.update(setId, { updatedAt: t })
        return puzzles
      })
    },

    async updatePuzzle(
      id: Id,
      changes: Partial<Pick<Puzzle, 'fen' | 'solution' | 'title' | 'note' | 'ticks'>>,
    ) {
      const existing = await db.puzzles.get(id)
      if (!existing) throw new Error('Puzzle not found.')
      const update: Partial<Puzzle> = { ...changes, updatedAt: now() }
      if (changes.fen !== undefined || changes.solution !== undefined) {
        const parsed = normalizeSolution(changes.fen ?? existing.fen, changes.solution ?? existing.solution)
        if (!parsed.ok) throw new Error(parsed.error)
        update.fen = parsed.puzzle.fen
        update.solution = parsed.puzzle.solution
      }
      await db.puzzles.update(id, update)
    },

    /**
     * Updates puzzles already in the set from imported copies (same position
     * and line), so a newer file can be imported without losing training
     * history. Ticked moves are replaced. A note is only replaced when the
     * imported one starts with it, so nothing the user wrote is lost. Returns
     * the inputs that matched no existing puzzle.
     */
    async updateFromImport(setId: Id, inputs: PuzzleInput[]): Promise<{ updated: number; rest: PuzzleInput[] }> {
      return db.transaction('rw', db.puzzles, async () => {
        const existing = await this.listPuzzles(setId)
        const key = (fen: string, solution: string[]) => `${fen}|${solution.join(' ')}`
        const byKey = new Map(existing.map((p) => [key(p.fen, p.solution), p]))
        let updated = 0
        const rest: PuzzleInput[] = []
        for (const input of inputs) {
          const parsed = normalizeSolution(input.fen, input.solution)
          const match = parsed.ok ? byKey.get(key(parsed.puzzle.fen, parsed.puzzle.solution)) : undefined
          if (!match) {
            rest.push(input)
            continue
          }
          const changes: Partial<Puzzle> = {}
          const ticks = input.ticks ?? []
          if (ticks.length && ticks.join() !== (match.ticks ?? []).join()) changes.ticks = ticks
          const note = input.note ?? ''
          if (note !== match.note && note.startsWith(match.note.trim())) changes.note = note
          if (Object.keys(changes).length) {
            await db.puzzles.update(match.id, { ...changes, updatedAt: now() })
            updated++
          }
        }
        return { updated, rest }
      })
    },

    /** Removes a puzzle and closes the gap in the order of the rest. */
    async deletePuzzle(id: Id) {
      await db.transaction('rw', db.puzzles, async () => {
        const puzzle = await db.puzzles.get(id)
        if (!puzzle) return
        await db.puzzles.delete(id)
        const rest = await this.listPuzzles(puzzle.setId)
        await Promise.all(rest.map((p, i) => db.puzzles.update(p.id, { order: i })))
      })
    },

    /** Sets the order of a set's puzzles to match `orderedIds`. */
    async reorderPuzzles(setId: Id, orderedIds: Id[]) {
      await db.transaction('rw', db.puzzles, async () => {
        const current = await this.listPuzzles(setId)
        const same =
          current.length === orderedIds.length && current.every((p) => orderedIds.includes(p.id))
        if (!same) throw new Error('The new order must list every puzzle in the set exactly once.')
        await Promise.all(orderedIds.map((id, i) => db.puzzles.update(id, { order: i })))
      })
    },

    // ---- Cycles ----
    async listCycles(setId: Id): Promise<Cycle[]> {
      return db.cycles.where('[setId+number]').between([setId, Dexie.minKey], [setId, Dexie.maxKey]).toArray()
    },

    async getCycle(id: Id): Promise<Cycle | undefined> {
      return db.cycles.get(id)
    },

    /** The most recent cycle that hasn't been finished yet, if any. */
    async currentCycle(setId: Id): Promise<Cycle | undefined> {
      const cycles = await this.listCycles(setId)
      const last = cycles[cycles.length - 1]
      return last && last.completedAt === null ? last : undefined
    },

    /** Abandons a cycle and its results. */
    async deleteCycle(id: Id) {
      await db.cycles.delete(id)
    },

    async startCycle(setId: Id): Promise<Cycle> {
      return db.transaction('rw', db.cycles, async () => {
        const cycles = await db.cycles.where('setId').equals(setId).toArray()
        const unfinished = cycles.find((c) => c.completedAt === null)
        if (unfinished) return unfinished
        const count = Math.max(0, ...cycles.map((c) => c.number))
        const cycle: Cycle = {
          id: newId(),
          setId,
          number: count + 1,
          startedAt: now(),
          completedAt: null,
          attempts: [],
        }
        await db.cycles.add(cycle)
        return cycle
      })
    },

    /** Changes the points of an attempt that was already recorded. */
    async updateAttemptScore(cycleId: Id, puzzleId: Id, score: { firstMove: boolean; ticksSeen: boolean[] }) {
      await db.transaction('rw', db.cycles, async () => {
        const cycle = await db.cycles.get(cycleId)
        if (!cycle) throw new Error('Cycle not found.')
        const attempts = cycle.attempts.map((a) => (a.puzzleId === puzzleId ? { ...a, ...score } : a))
        await db.cycles.put({ ...cycle, attempts })
      })
    },

    /** Records (or replaces) the result for one puzzle in a cycle. */
    async recordAttempt(cycleId: Id, attempt: Omit<Attempt, 'attemptedAt'>): Promise<Cycle> {
      return db.transaction('rw', db.cycles, db.puzzles, async () => {
        const cycle = await db.cycles.get(cycleId)
        if (!cycle) throw new Error('Cycle not found.')
        const attempts = cycle.attempts.filter((a) => a.puzzleId !== attempt.puzzleId)
        attempts.push({ ...attempt, attemptedAt: now() })
        const total = await db.puzzles.where('setId').equals(cycle.setId).count()
        const completedAt = attempts.length >= total ? now() : null
        const updated = { ...cycle, attempts, completedAt }
        await db.cycles.put(updated)
        return updated
      })
    },
  }
}

export type Repository = ReturnType<typeof createRepository>
