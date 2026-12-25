import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RecentMatch } from '../shared/types'
import { fetchDoubleDowns } from './replay'
import { getReplayUrl } from './stats'
import { store } from './store'

const cachePath = (): string => join(app.getPath('userData'), 'double-downs.json')

/** The replay of a match that just ended appears later, so such a match is tried again. */
const FRESH = 24 * 60 * 60 * 1000
const RETRY_AFTER = 4 * 60 * 1000

/** match id → when it was checked without a result in this session: no replay, or an error */
const skipped = new Map<number, number>()
let queue: RecentMatch[] = []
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
 * `retryNow`: the user asked, do not wait with the fresh matches.
 */
export async function checkDoubleDowns(matches: RecentMatch[], busy: () => boolean, retryNow = false): Promise<void> {
  const s = store()
  const isWanted = ({ matchId, startTime, duration }: RecentMatch): boolean => {
    if (matchId in s.state.doubleDowns) return false
    const at = skipped.get(matchId)
    if (at === undefined) return true
    const fresh = Date.now() - (startTime + duration) * 1000 < FRESH
    return fresh && Date.now() - at > RETRY_AFTER
  }
  if (retryNow) for (const m of matches) if (Date.now() - (m.startTime + m.duration) * 1000 < FRESH) skipped.delete(m.matchId)
  queue = [...new Map([...matches, ...queue].map((m) => [m.matchId, m])).values()].filter(isWanted)
  if (running) return
  running = true
  try {
    while (queue.length > 0 && !busy()) {
      const match = queue.shift()!
      if (!isWanted(match)) continue
      const id = match.matchId
      try {
        const url = await getReplayUrl(id, s.state.settings.openDotaApiKey)
        const slots = url ? await fetchDoubleDowns(url) : null
        if (slots) {
          s.set({ doubleDowns: { ...s.state.doubleDowns, [id]: slots } })
          writeFileSync(cachePath(), JSON.stringify(s.state.doubleDowns))
        } else skipped.set(id, Date.now())
      } catch (e) {
        skipped.set(id, Date.now())
        s.log(`Double down of match ${id}: ${(e as Error).message}`)
      }
    }
  } finally {
    running = false
  }
}
