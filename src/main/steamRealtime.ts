import type { RosterPlayer, SteamInfo } from '../shared/types'

/**
 * Uses the official Steam Web API (needs a free personal key from https://steamcommunity.com/dev/apikey):
 *  1. ISteamUser/GetPlayerSummaries → `gameserversteamid` of the server you are playing on
 *     (requires your Steam profile "Game details" to be public)
 *  2. IDOTA2MatchStats_570/GetRealtimeStats → the 10 players with team and hero
 * This is the same data Valve exposes to spectators; nothing is read from the game process.
 */
export async function fetchServerSteamId(apiKey: string, steamId64: string): Promise<string | null> {
  const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(apiKey)}&steamids=${steamId64}`
  const res = await fetch(url)
  throwIfKeyRejected(res)
  if (!res.ok) throw new Error(`Steam GetPlayerSummaries HTTP ${res.status}`)
  const json = (await res.json()) as { response?: { players?: { gameserversteamid?: string }[] } }
  return json.response?.players?.[0]?.gameserversteamid ?? null
}

/** Steam does not accept the Web API key (mistyped, revoked or not a key at all). */
export class SteamKeyError extends Error {
  constructor() {
    super('Steam rejected the Web API key')
  }
}

function throwIfKeyRejected(res: Response): void {
  if (res.status === 401 || res.status === 403) throw new SteamKeyError()
}

/** Throws SteamKeyError when the key is not valid. */
export async function checkSteamKey(apiKey: string): Promise<void> {
  const res = await fetch(
    `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(apiKey)}&steamids=76561197960265729`
  )
  throwIfKeyRejected(res)
}

interface RealtimeResponse {
  match?: { matchid?: string }
  teams?: {
    team_number?: number
    players?: { accountid?: number; name?: string; heroid?: number; team?: number; playerid?: number }[]
  }[]
}

export async function fetchRealtimeRoster(
  apiKey: string,
  serverSteamId: string
): Promise<{ matchId: string | null; players: RosterPlayer[] } | null> {
  const url = `https://api.steampowered.com/IDOTA2MatchStats_570/GetRealtimeStats/v1/?key=${encodeURIComponent(apiKey)}&server_steam_id=${serverSteamId}`
  const res = await fetch(url)
  throwIfKeyRejected(res)
  if (!res.ok) return null // no live data for this server yet
  const json = (await res.json()) as RealtimeResponse
  const players: RosterPlayer[] = []
  for (const team of json.teams ?? []) {
    for (const p of team.players ?? []) {
      if (!p.accountid) continue
      const t = (p.team ?? team.team_number) === 3 ? 1 : 0
      players.push({
        accountId: p.accountid,
        team: t,
        slot: p.playerid ?? null,
        heroId: p.heroid && p.heroid > 0 ? p.heroid : null,
        name: p.name
      })
    }
  }
  if (players.length === 0) return null
  return { matchId: json.match?.matchid ?? null, players }
}

const STEAM64_BASE = 76561197960265728n

/**
 * Public Steam profile facts for Dota account ids. Works even when the player hides their
 * Dota match data — that is a separate setting from Steam profile privacy.
 *  - GetPlayerSummaries (batched): profile visibility, account creation date
 *  - GetSteamLevel / GetOwnedGames (public profiles only): Steam level, Dota hours
 */
export async function getSteamInfo(apiKey: string, accountIds: number[]): Promise<Record<number, SteamInfo>> {
  const key = encodeURIComponent(apiKey)
  const to64 = (id: number): string => (BigInt(id) + STEAM64_BASE).toString()
  const result: Record<number, SteamInfo> = {}

  const res = await fetch(
    `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${accountIds.map(to64).join(',')}`
  )
  if (!res.ok) throw new Error(`GetPlayerSummaries HTTP ${res.status}`)
  const json = (await res.json()) as {
    response?: { players?: { steamid: string; communityvisibilitystate?: number; timecreated?: number }[] }
  }
  const summaries = new Map((json.response?.players ?? []).map((p) => [p.steamid, p]))

  await Promise.all(
    accountIds.map(async (id) => {
      const sum = summaries.get(to64(id))
      const info: SteamInfo = {
        profilePublic: sum?.communityvisibilitystate === 3,
        createdAt: sum?.timecreated ?? null,
        level: null,
        dotaHours: null,
        dotaHours2w: null
      }
      if (info.profilePublic) {
        const [lvl, games] = await Promise.all([
          fetch(`https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=${key}&steamid=${to64(id)}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(
            `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${key}&steamid=${to64(id)}&include_played_free_games=1&appids_filter%5B0%5D=570`
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        ])
        info.level = (lvl as { response?: { player_level?: number } } | null)?.response?.player_level ?? null
        const dota = (games as { response?: { games?: { appid: number; playtime_forever?: number; playtime_2weeks?: number }[] } } | null)
          ?.response?.games?.find((g) => g.appid === 570)
        if (dota?.playtime_forever) info.dotaHours = Math.round(dota.playtime_forever / 60)
        if (dota) info.dotaHours2w = Math.round((dota.playtime_2weeks ?? 0) / 60)
      }
      result[id] = info
    })
  )
  return result
}
