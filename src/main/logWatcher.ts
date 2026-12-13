import { EventEmitter } from 'node:events'
import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { RosterPlayer } from '../shared/types'

/**
 * Tails Dota's own text logs (read-only):
 *  - console.log  — written when Dota is launched with the `-condebug` launch option
 *  - server_log.txt — older Dota builds wrote lobby info here
 * Looks for lobby lines listing players as `[U:1:<accountId>]`.
 */
export class LogWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null
  private offsets = new Map<string, number>()
  private files: string[] = []

  start(dotaDir: string): void {
    this.stop()
    this.files = [join(dotaDir, 'console.log'), join(dotaDir, 'server_log.txt')]
    for (const f of this.files) {
      if (existsSync(f)) {
        const size = statSync(f).size
        // Look back a bit so we catch a lobby line if the app starts mid-match.
        this.offsets.set(f, Math.max(0, size - 256 * 1024))
      }
    }
    this.timer = setInterval(() => this.poll(), 1000)
    this.poll()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.offsets.clear()
  }

  anyFileExists(): boolean {
    return this.files.some((f) => existsSync(f))
  }

  private poll(): void {
    for (const f of this.files) {
      try {
        if (!existsSync(f)) continue
        const size = statSync(f).size
        let offset = this.offsets.get(f) ?? 0
        if (size < offset) offset = 0 // file was truncated (new Dota session)
        if (size === offset) continue
        const len = Math.min(size - offset, 4 * 1024 * 1024)
        const buf = Buffer.alloc(len)
        const fd = openSync(f, 'r')
        readSync(fd, buf, 0, len, offset)
        closeSync(fd)
        this.offsets.set(f, offset + len)
        for (const line of buf.toString('utf8').split(/\r?\n/)) {
          const roster = parseLobbyLine(line)
          if (roster) this.emit('roster', roster, line)
        }
      } catch {
        /* file locked or rotated; try again next tick */
      }
    }
  }
}

/**
 * Parses a line listing lobby members. Two known formats:
 *   "... 0:[U:1:111] 1:[U:1:222] ... 9:[U:1:999] ..."  (slot-indexed, slots 0-4 Radiant, 5-9 Dire)
 *   any line containing >= 5 distinct "[U:1:N]" ids (team unknown)
 * Returns null for lines that do not look like a lobby listing.
 */
export function parseLobbyLine(line: string): RosterPlayer[] | null {
  if (!line.includes('[U:1:')) return null

  const slotted = [...line.matchAll(/(\d{1,2}):\[U:1:(\d+)\]/g)]
  if (slotted.length >= 5) {
    const seen = new Set<number>()
    const players: RosterPlayer[] = []
    for (const m of slotted) {
      const slot = Number(m[1])
      const accountId = Number(m[2])
      if (seen.has(accountId) || slot > 9) continue
      seen.add(accountId)
      players.push({ accountId, slot, team: slot < 5 ? 0 : 1, heroId: null })
    }
    return players.length >= 5 ? players : null
  }

  const ids = [...new Set([...line.matchAll(/\[U:1:(\d+)\]/g)].map((m) => Number(m[1])))]
  if (ids.length >= 5 && ids.length <= 24) {
    return ids.slice(0, 10).map((accountId) => ({ accountId, slot: null, team: null, heroId: null }))
  }
  return null
}
