import { EventEmitter } from 'node:events'
import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { RosterPlayer } from '../shared/types'

/**
 * Tails Dota's own text logs (read-only):
 *  - console.log    — written when Dota is launched with the `-condebug` launch option
 *  - server_log.txt — older Dota builds wrote lobby info here
 *
 * Events:
 *  - 'roster'  (players: RosterPlayer[])  players seen in the current game
 *  - 'server'  (serverSteamId: string)    64-bit id of the game server we connected to
 *  - 'reset'   ()                          the local game ended / a new one starts
 */
export class LogWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null
  private offsets = new Map<string, number>()
  private partial = new Map<string, string>()
  private files: string[] = []
  private parser = new LogParser()

  start(dotaDir: string): void {
    this.stop()
    this.files = [join(dotaDir, 'console.log'), join(dotaDir, 'server_log.txt')]
    for (const f of this.files) {
      if (existsSync(f)) {
        const size = statSync(f).size
        // Look back a bit so we catch the current game if the app starts mid-match.
        this.offsets.set(f, Math.max(0, size - 512 * 1024))
      }
    }
    this.timer = setInterval(() => this.poll(), 1000)
    this.poll()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.offsets.clear()
    this.partial.clear()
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
        if (size < offset) {
          offset = 0 // file was truncated: Dota restarted
          this.partial.delete(f)
        }
        if (size === offset) continue
        const len = Math.min(size - offset, 4 * 1024 * 1024)
        const buf = Buffer.alloc(len)
        const fd = openSync(f, 'r')
        readSync(fd, buf, 0, len, offset)
        closeSync(fd)
        this.offsets.set(f, offset + len)

        const text = (this.partial.get(f) ?? '') + buf.toString('utf8')
        const lines = text.split(/\r?\n/)
        this.partial.set(f, lines.pop() ?? '') // keep an unfinished last line for the next read
        this.feed(lines)
      } catch {
        /* file locked or rotated; try again next tick */
      }
    }
  }

  private feed(lines: string[]): void {
    let rosterChanged = false
    for (const line of lines) {
      const r = this.parser.parse(line)
      if (r.reset) {
        if (rosterChanged) this.emit('roster', this.parser.roster())
        rosterChanged = false
        this.emit('reset')
      }
      if (r.server) this.emit('server', r.server, r.matchId ?? null)
      if (r.lobby) this.emit('roster', r.lobby) // full lobby listing replaces everything
      if (r.changed) rosterChanged = true
    }
    if (rosterChanged) this.emit('roster', this.parser.roster())
  }
}

export interface ParseResult {
  reset?: boolean
  changed?: boolean
  server?: string
  /** match id from the same log line as `server`, if present */
  matchId?: string
  lobby?: RosterPlayer[]
}

/**
 * Line-by-line parser, kept free of I/O so it can be tested on real log files.
 *
 * Known formats (all from Dota's own logs):
 *  1. Player resource lines of the game server (present for local / lobby games hosted on this PC):
 *       [Server] PR:SetConnectionState 0:[U:1:1002414158] DOTA_CONNECTION_STATE_CONNECTED ...
 *       [Server] PR:SetSelectedHero 0:[U:1:1002414158] npc_dota_hero_drow_ranger(6)
 *     "0:" is the player id: 0-4 Radiant, 5-9 Dire.
 *  2. Name lines:  [Server] SV:  "Name<0><[U:1:1002414158]><>" STEAM USERID validated
 *  3. Legacy lobby line with all slots: "... 0:[U:1:111] 1:[U:1:222] ... 9:[U:1:999]"
 *  4. Client connecting to a game server (online games):
 *       LOBBY STATE RUN: lobby N: Player AccountID X connecting to MatchID M at ServerID [A:1:a:i] ...
 *       [Client] CL:  Connected to '=[A:1:a:i]'
 *     → 64-bit server steam id (+ match id) for Steam's GetRealtimeStats.
 *     The client log never lists the other players of an online game.
 */
export class LogParser {
  private players = new Map<number, RosterPlayer>()

  roster(): RosterPlayer[] {
    return [...this.players.values()].sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99))
  }

  parse(line: string): ParseResult {
    if (
      line.includes("entering state 'DOTA_GAMERULES_STATE_INIT'") ||
      line.includes('Server shutting down')
    ) {
      this.players.clear()
      return { reset: true }
    }

    // "LOBBY STATE RUN: lobby N: Player AccountID X connecting to MatchID M at ServerID [A:1:a:i] ..."
    const server = line.match(/\[A:1:(\d+):(\d+)\]/)
    // Only the lines that announce a NEW connection (not "Closing ... Connection" after the game).
    if (server && (/LOBBY STATE RUN:.*connecting to/.test(line) || /CL:\s+Connected to '/.test(line))) {
      // SteamID64 = universe(1) << 56 | type(4 = anon game server) << 52 | instance << 32 | account
      const id = (1n << 56n) | (4n << 52n) | (BigInt(server[2]) << 32n) | BigInt(server[1])
      const matchId = line.match(/MatchID (\d+)/)?.[1]
      return { server: id.toString(), matchId }
    }

    if (!line.includes('[U:1:')) return {}

    const lobby = parseLobbyLine(line)
    if (lobby) {
      this.players.clear()
      for (const p of lobby) this.players.set(p.accountId, p)
      return { lobby }
    }

    const pr = line.match(/PR:(\w+) (\d{1,2}):\[U:1:(\d+)\](.*)$/)
    if (pr) {
      const [, , slotStr, idStr, rest] = pr
      const changed = this.upsert(Number(idStr), Number(slotStr))
      if (pr[1] === 'SetSelectedHero') {
        const hero = rest.match(/\((\d+)\)/)
        const p = this.players.get(Number(idStr))
        if (hero && p && p.heroId !== Number(hero[1])) {
          p.heroId = Number(hero[1])
          return { changed: true }
        }
      }
      return { changed }
    }

    const sv = line.match(/"(.+)<(\d{1,2})><\[U:1:(\d+)\]><[^>]*>"/)
    if (sv) {
      const changed = this.upsert(Number(sv[3]), Number(sv[2]))
      const p = this.players.get(Number(sv[3]))!
      if (p.name !== sv[1]) {
        p.name = sv[1]
        return { changed: true }
      }
      return { changed }
    }
    return {}
  }

  private upsert(accountId: number, slot: number): boolean {
    if (!accountId || slot > 23) return false
    const existing = this.players.get(accountId)
    const team = slot < 5 ? 0 : slot < 10 ? 1 : null
    if (existing && existing.slot === slot) return false
    this.players.set(accountId, { ...(existing ?? { heroId: null }), accountId, slot, team })
    return true
  }
}

/**
 * Legacy format: one line listing lobby members.
 *   "... 0:[U:1:111] 1:[U:1:222] ... 9:[U:1:999] ..."  (slot-indexed, slots 0-4 Radiant, 5-9 Dire)
 *   or any line with >= 5 distinct "[U:1:N]" ids (team unknown)
 */
export function parseLobbyLine(line: string): RosterPlayer[] | null {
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
