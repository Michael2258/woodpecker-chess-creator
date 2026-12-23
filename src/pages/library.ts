import { repo } from '../repo'

/** Everything the home and folder pages list: folders, and sets with their puzzle counts. */
export async function loadLibrary() {
  const [folders, sets] = await Promise.all([repo.listFolders(), repo.listSets()])
  return {
    folders,
    sets: await Promise.all(sets.map(async (s) => ({ ...s, puzzleCount: (await repo.listPuzzles(s.id)).length }))),
  }
}
