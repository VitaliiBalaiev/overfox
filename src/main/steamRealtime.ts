import type { RosterPlayer } from '../shared/types'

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
  if (!res.ok) throw new Error(`Steam GetPlayerSummaries HTTP ${res.status}`)
  const json = (await res.json()) as { response?: { players?: { gameserversteamid?: string }[] } }
  return json.response?.players?.[0]?.gameserversteamid ?? null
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
  if (!res.ok) return null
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
