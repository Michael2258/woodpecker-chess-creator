import { beforeEach, describe, expect, it } from 'vitest'
import { WoodpeckerDB } from './db'
import { createRepository, type Repository } from './repository'

const FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'

let repo: Repository
let clock = 0

beforeEach(async () => {
  const db = new WoodpeckerDB(`test-${crypto.randomUUID()}`)
  clock = 0
  repo = createRepository(db, () => ++clock)
})

describe('repository', () => {
  it('creates, lists, renames and deletes sets', async () => {
    const a = await repo.createSet('Simple')
    const b = await repo.createSet(' Intermediate ')
    expect(b.name).toBe('Intermediate')
    expect((await repo.listSets()).map((s) => s.id)).toEqual([b.id, a.id])

    await repo.updateSet(a.id, { name: 'Easy' })
    expect((await repo.getSet(a.id))?.name).toBe('Easy')

    await repo.deleteSet(a.id)
    expect((await repo.listSets()).map((s) => s.id)).toEqual([b.id])
  })

  it('rejects a set without a name', async () => {
    await expect(repo.createSet('   ')).rejects.toThrow()
  })

  it('adds puzzles in order and keeps notes', async () => {
    const set = await repo.createSet('S')
    const p1 = await repo.addPuzzle(set.id, { fen: FEN, solution: ['h5f7'], title: '#1', note: 'mate' })
    const p2 = await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    expect(p1.solution).toEqual(['Qxf7#'])
    expect((await repo.listPuzzles(set.id)).map((p) => [p.id, p.order, p.note])).toEqual([
      [p1.id, 0, 'mate'],
      [p2.id, 1, ''],
    ])
  })

  it('rejects puzzles with an illegal or empty solution', async () => {
    const set = await repo.createSet('S')
    await expect(repo.addPuzzle(set.id, { fen: FEN, solution: ['e5'] })).rejects.toThrow(/Move 1/)
    await expect(repo.addPuzzle(set.id, { fen: FEN, solution: [] })).rejects.toThrow()
  })

  it('adds several puzzles at once after the existing ones', async () => {
    const set = await repo.createSet('S')
    await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    const added = await repo.addPuzzles(set.id, [
      { fen: FEN, solution: ['h5f7'], title: 'A', note: 'n' },
      { fen: FEN, solution: ['Qxf7#'], title: 'B' },
    ])
    expect(added.map((p) => p.solution)).toEqual([['Qxf7#'], ['Qxf7#']])
    expect((await repo.listPuzzles(set.id)).map((p) => [p.order, p.title, p.note])).toEqual([
      [0, '', ''],
      [1, 'A', 'n'],
      [2, 'B', ''],
    ])
  })

  it('adds nothing when one puzzle in a batch is invalid', async () => {
    const set = await repo.createSet('S')
    await expect(
      repo.addPuzzles(set.id, [
        { fen: FEN, solution: ['Qxf7#'] },
        { fen: FEN, solution: ['e5'], title: 'Bad' },
      ]),
    ).rejects.toThrow(/Bad: Move 1/)
    expect(await repo.listPuzzles(set.id)).toEqual([])
  })

  it('updates, reorders and deletes puzzles', async () => {
    const set = await repo.createSet('S')
    const ids = []
    for (let i = 0; i < 3; i++) ids.push((await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })).id)

    await repo.updatePuzzle(ids[0], { note: 'remember the f7 weakness' })
    await repo.reorderPuzzles(set.id, [ids[2], ids[0], ids[1]])
    let list = await repo.listPuzzles(set.id)
    expect(list.map((p) => p.id)).toEqual([ids[2], ids[0], ids[1]])
    expect(list[1].note).toBe('remember the f7 weakness')

    await repo.deletePuzzle(ids[0])
    list = await repo.listPuzzles(set.id)
    expect(list.map((p) => [p.id, p.order])).toEqual([[ids[2], 0], [ids[1], 1]])

    await expect(repo.reorderPuzzles(set.id, [ids[2]])).rejects.toThrow()
  })

  it('runs cycles and marks them complete once every puzzle is attempted', async () => {
    const set = await repo.createSet('S')
    const p1 = await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    const p2 = await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })

    const c1 = await repo.startCycle(set.id)
    expect(c1.number).toBe(1)
    let c = await repo.recordAttempt(c1.id, { puzzleId: p1.id, solved: true, timeMs: 5000 })
    expect(c.completedAt).toBeNull()
    c = await repo.recordAttempt(c1.id, { puzzleId: p2.id, solved: false, timeMs: 9000 })
    expect(c.completedAt).not.toBeNull()

    const c2 = await repo.startCycle(set.id)
    expect(c2.number).toBe(2)
    // Starting again while a cycle is open resumes it instead of making a new one.
    expect((await repo.startCycle(set.id)).id).toBe(c2.id)
    expect((await repo.currentCycle(set.id))?.id).toBe(c2.id)
    expect((await repo.listCycles(set.id)).map((x) => x.number)).toEqual([1, 2])

    await repo.deleteSet(set.id)
    expect(await repo.listCycles(set.id)).toEqual([])
    expect(await repo.listPuzzles(set.id)).toEqual([])
  })

  it('abandons a cycle and numbers the next one after the last kept cycle', async () => {
    const set = await repo.createSet('S')
    await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    const c1 = await repo.startCycle(set.id)
    await repo.deleteCycle(c1.id)
    expect(await repo.currentCycle(set.id)).toBeUndefined()
    expect((await repo.startCycle(set.id)).number).toBe(1)
  })

  it('fills in ticks of puzzles already in the set instead of adding them again', async () => {
    const set = await repo.createSet('S')
    const p = await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    const other = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    const { updated, rest } = await repo.updateFromImport(set.id, [
      { fen: FEN, solution: ['h5f7'], ticks: ['4.Qxf7#'] },
      { fen: other, solution: ['e5'] },
    ])
    expect(updated).toBe(1)
    expect(rest.map((r) => r.fen)).toEqual([other])
    expect((await repo.listPuzzles(set.id)).map((x) => [x.id, x.ticks])).toEqual([[p.id, ['4.Qxf7#']]])
  })

  it('records points with an attempt and lets them be changed', async () => {
    const set = await repo.createSet('S')
    const p = await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    const c = await repo.startCycle(set.id)
    await repo.recordAttempt(c.id, { puzzleId: p.id, solved: false, timeMs: 5, sessionId: 's1', firstMove: false, ticksSeen: [false] })
    await repo.updateAttemptScore(c.id, p.id, { firstMove: true, ticksSeen: [true] })
    const [a] = (await repo.getCycle(c.id))!.attempts
    expect([a.sessionId, a.firstMove, a.ticksSeen]).toEqual(['s1', true, [true]])
  })

  it('groups sets in folders without mixing the two up', async () => {
    const folder = await repo.createFolder(' Openings ')
    const loose = await repo.createSet('Easy')
    const inside = await repo.createSet('Catalan', '', folder.id)
    expect((await repo.listFolders()).map((f) => f.name)).toEqual(['Openings'])
    expect((await repo.listSets()).map((s) => [s.name, s.folderId])).toEqual([['Catalan', folder.id], ['Easy', undefined]])
    expect(await repo.getSet(folder.id)).toBeUndefined()

    await repo.moveSet(loose.id, folder.id)
    await repo.moveSet(inside.id, null)
    expect((await repo.getSet(loose.id))?.folderId).toBe(folder.id)
    expect(await repo.getSet(inside.id)).not.toHaveProperty('folderId')

    await expect(repo.createFolder('')).rejects.toThrow(/name/)
    await expect(repo.createFolder('openings')).rejects.toThrow(/already/)
    await repo.renameFolder(folder.id, 'OPENINGS')
    expect((await repo.findFolder('openings'))?.name).toBe('OPENINGS')
  })

  it('keeps the sets of a deleted folder', async () => {
    const folder = await repo.createFolder('Openings')
    const set = await repo.createSet('Catalan', '', folder.id)
    await repo.addPuzzle(set.id, { fen: FEN, solution: ['Qxf7#'] })
    await repo.deleteFolder(folder.id)
    expect(await repo.listFolders()).toEqual([])
    expect((await repo.getSet(set.id))?.folderId).toBeUndefined()
    expect(await repo.listPuzzles(set.id)).toHaveLength(1)
  })

  it('extends the notes of puzzles already in the set, but keeps notes the user changed', async () => {
    const set = await repo.createSet('S')
    const other = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    const a = { fen: FEN, solution: ['Qxf7#'], note: 'Mate.' }
    const b = { fen: other, solution: ['e5'], note: 'My own words' }
    await repo.addPuzzles(set.id, [a, b])
    const file = [
      { ...a, note: 'Mate. https://lichess.org/x' },
      { ...b, note: 'Open game. https://lichess.org/y' },
    ]
    expect(await repo.updateFromImport(set.id, file)).toEqual({ updated: 1, rest: [] })
    expect((await repo.listPuzzles(set.id)).map((p) => p.note)).toEqual(['Mate. https://lichess.org/x', 'My own words'])
    // Importing the same file again changes nothing.
    expect((await repo.updateFromImport(set.id, file)).updated).toBe(0)
  })

  it('splits a set by opening, moving notes and progress along', async () => {
    const folder = await repo.createFolder('Openings')
    const set = await repo.createSet('All', '', folder.id)
    const [a, b1, b2] = await repo.addPuzzles(set.id, [
      { fen: FEN, solution: ['Qxf7#'], title: 'Catalan: main line', note: 'mine' },
      { fen: FEN, solution: ['Qxf7#'], title: 'Slav, sidelines: main line' },
      { fen: FEN, solution: ['Qxf7#'], title: 'Slav, sidelines: 4...g6' },
    ])
    const c = await repo.startCycle(set.id)
    await repo.recordAttempt(c.id, { puzzleId: a.id, solved: true, timeMs: 1, sessionId: 's' })
    await repo.recordAttempt(c.id, { puzzleId: b1.id, solved: false, timeMs: 1 })

    await repo.splitSet(set.id)
    const [first, second, ...none] = await repo.listSets()
    expect(none).toEqual([])
    expect([first, second].map((s) => [s.name, s.folderId])).toEqual([['Catalan', folder.id], ['Slav, sidelines', folder.id]])
    expect((await repo.listPuzzles(first.id)).map((p) => [p.id, p.note])).toEqual([[a.id, 'mine']])
    expect((await repo.listPuzzles(second.id)).map((p) => [p.id, p.order])).toEqual([[b1.id, 0], [b2.id, 1]])

    // Catalan was finished; the Slav cycle carries on where it was.
    const [done] = await repo.listCycles(first.id)
    expect(done.completedAt).not.toBeNull()
    expect(done.attempts).toMatchObject([{ puzzleId: a.id, solved: true, sessionId: 's' }])
    const open = await repo.currentCycle(second.id)
    expect(open?.attempts.map((x) => x.puzzleId)).toEqual([b1.id])
    expect(await repo.listCycles(set.id)).toEqual([])
  })

  it('does not split a set without grouped titles', async () => {
    const set = await repo.createSet('S')
    await repo.addPuzzles(set.id, [
      { fen: FEN, solution: ['Qxf7#'], title: 'Catalan: main line' },
      { fen: FEN, solution: ['Qxf7#'], title: '2. Steinitz' },
    ])
    await expect(repo.splitSet(set.id)).rejects.toThrow(/no groups/)
    expect(await repo.listPuzzles(set.id)).toHaveLength(2)
  })
})
