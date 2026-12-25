import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fetchDoubleDowns } from './replay'
import { getReplayUrl } from './stats'
import { store } from './store'

const cachePath = (): string => join(app.getPath('userData'), 'double-downs.json')

/** checked without a result in this session: no replay, or an error */
const skipped = new Set<number>()
let queue: number[] = []
let running = false

export function loadDoubleDownCache(): void {
  try {
    store().set({ doubleDowns: JSON.parse(readFileSync(cachePath(), 'utf8')) })
  } catch {
    /* no file yet */
  }
}

/**
 * Checks the matches one after another in the background (about 3 MB each, once per match).
 * Stops while `busy()`, so nothing is downloaded during a game; the next call goes on.
 */
export async function checkDoubleDowns(matchIds: number[], busy: () => boolean): Promise<void> {
  const s = store()
  const isNew = (id: number): boolean => !(id in s.state.doubleDowns) && !skipped.has(id)
  queue = [...new Set([...matchIds, ...queue])].filter(isNew)
  if (running) return
  running = true
  try {
    while (queue.length > 0 && !busy()) {
      const id = queue.shift()!
      if (!isNew(id)) continue
      try {
        const url = await getReplayUrl(id, s.state.settings.openDotaApiKey)
        const slots = url ? await fetchDoubleDowns(url) : null
        if (slots) {
          s.set({ doubleDowns: { ...s.state.doubleDowns, [id]: slots } })
          writeFileSync(cachePath(), JSON.stringify(s.state.doubleDowns))
        } else skipped.add(id)
      } catch (e) {
        skipped.add(id)
        s.log(`Double down of match ${id}: ${(e as Error).message}`)
      }
    }
  } finally {
    running = false
  }
}
