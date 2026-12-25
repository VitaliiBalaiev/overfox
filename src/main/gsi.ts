import { createServer, type Server } from 'node:http'
import { EventEmitter } from 'node:events'
import type { AddressInfo } from 'node:net'
import type { GamePhase } from '../shared/types'

/** Subset of the Dota 2 Game State Integration payload that we use. */
export interface GsiPayload {
  auth?: { token?: string }
  provider?: { appid?: number; timestamp?: number }
  map?: { matchid?: string; game_state?: string; game_time?: number; win_team?: string }
  player?: {
    steamid?: string
    accountid?: string
    name?: string
    activity?: string
    team_name?: string
    player_slot?: number
  }
  hero?: { id?: number; name?: string }
}

export interface GsiUpdate {
  phase: GamePhase
  rawGameState: string | null
  matchId: string | null
  accountId: number | null
  steamId: string | null
  heroId: number | null
  team: 0 | 1 | null
}

export function phaseFromGameState(state: string | undefined, activity: string | undefined): GamePhase {
  if (!state) return activity === 'menu' || activity === undefined ? 'menu' : 'idle'
  switch (state) {
    case 'DOTA_GAMERULES_STATE_INIT':
    case 'DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD':
    case 'DOTA_GAMERULES_STATE_WAIT_FOR_MAP_TO_LOAD':
      return 'loading'
    case 'DOTA_GAMERULES_STATE_HERO_SELECTION':
    case 'DOTA_GAMERULES_STATE_STRATEGY_TIME':
    case 'DOTA_GAMERULES_STATE_TEAM_SHOWCASE':
    case 'DOTA_GAMERULES_STATE_PLAYER_DRAFT':
      return 'draft'
    case 'DOTA_GAMERULES_STATE_PRE_GAME':
    case 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS':
      return 'game'
    case 'DOTA_GAMERULES_STATE_POST_GAME':
    case 'DOTA_GAMERULES_STATE_DISCONNECT':
      return 'post'
    default:
      return 'game'
  }
}

export function parseGsi(p: GsiPayload): GsiUpdate {
  const accountId = p.player?.accountid ? Number(p.player.accountid) : null
  const heroId = p.hero?.id && p.hero.id > 0 ? p.hero.id : null
  const teamName = p.player?.team_name
  return {
    phase: phaseFromGameState(p.map?.game_state, p.player?.activity),
    rawGameState: p.map?.game_state ?? null,
    matchId: p.map?.matchid && p.map.matchid !== '0' ? p.map.matchid : null,
    accountId: accountId && Number.isFinite(accountId) ? accountId : null,
    steamId: p.player?.steamid ?? null,
    heroId,
    team: teamName === 'radiant' ? 0 : teamName === 'dire' ? 1 : null
  }
}

/** Tried in this order when the port from the settings is taken; 0 = any free port. */
const FALLBACK_PORTS = [43117, 38461, 27653, 0]

/** Local HTTP listener that Dota 2 POSTs game state to (127.0.0.1 only). */
export class GsiServer extends EventEmitter {
  private server: Server | null = null

  /** Listens on `port`, or on another free one when it is taken. Returns the port in use. */
  async start(port: number, token: string): Promise<number> {
    this.stop()
    const server = createServer((req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(200).end('overfox gsi')
        return
      }
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
        if (body.length > 2_000_000) req.destroy()
      })
      req.on('end', () => {
        res.writeHead(200).end()
        try {
          const payload = JSON.parse(body) as GsiPayload
          if (payload.auth?.token !== token) return
          this.emit('update', parseGsi(payload), payload)
        } catch {
          /* malformed payload */
        }
      })
    })
    let failure: unknown
    for (const candidate of [port, ...FALLBACK_PORTS]) {
      try {
        const used = await listen(server, candidate)
        server.on('error', (e) => this.emit('error', e))
        this.server = server
        return used
      } catch (e) {
        failure = e
        this.emit('error', e)
      }
    }
    throw failure
  }

  stop(): void {
    this.server?.close()
    this.server = null
  }
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      resolve((server.address() as AddressInfo).port)
    })
  })
}
