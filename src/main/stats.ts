import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HeroInfo, HeroStat, MatchInfo, MonthMatch, PlayerStats, RecentMatch, Role, WinLoss } from '../shared/types'

const API = 'https://api.opendota.com/api'
const CDN = 'https://cdn.cloudflare.steamstatic.com'
const STATS_TTL = 60 * 60 * 1000 // 1 hour
const HEROES_TTL = 7 * 24 * 60 * 60 * 1000
const DAY = 24 * 60 * 60
/** how many matches the lists of recent games show at once */
export const HISTORY_PAGE = 20

/** account id Valve uses for anonymous / bot slots */
export const ANONYMOUS_ID = 4294967295

interface CacheFile {
  heroes?: { at: number; data: Record<number, HeroInfo> }
  players: Record<number, PlayerStats>
}

let cache: CacheFile = { players: {} }
let cacheLoaded = false

function cachePath(): string {
  return join(app.getPath('userData'), 'stats-cache.json')
}

function loadCache(): void {
  if (cacheLoaded) return
  cacheLoaded = true
  try {
    cache = JSON.parse(readFileSync(cachePath(), 'utf8'))
    cache.players ??= {}
  } catch {
    cache = { players: {} }
  }
}

let saveTimer: NodeJS.Timeout | null = null
function saveCache(): void {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    // Keep the cache small: drop entries older than a day.
    const cutoff = Date.now() - DAY * 1000
    for (const [id, p] of Object.entries(cache.players)) if (p.fetchedAt < cutoff) delete cache.players[Number(id)]
    try {
      writeFileSync(cachePath(), JSON.stringify(cache))
    } catch {
      /* ignore */
    }
  }, 2000)
}

// --- tiny concurrency limiter + retry, to stay well within OpenDota's free rate limit (60/min) ---
let active = 0
const queue: (() => void)[] = []
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 4) await new Promise<void>((r) => queue.push(r))
  active++
  try {
    return await fn()
  } finally {
    active--
    queue.shift()?.()
  }
}

async function getJson<T>(path: string, apiKey: string): Promise<T> {
  const url = `${API}${path}${apiKey ? `${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(apiKey)}` : ''}`
  return limited(async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers: { 'User-Agent': 'Overfox/1.0' } })
      if (res.ok) return (await res.json()) as T
      if (res.status === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)))
        continue
      }
      throw new Error(`OpenDota ${res.status}`)
    }
  })
}

export async function getHeroes(apiKey: string): Promise<Record<number, HeroInfo>> {
  loadCache()
  if (cache.heroes && Date.now() - cache.heroes.at < HEROES_TTL) return cache.heroes.data
  const raw = await getJson<Record<string, { id: number; localized_name: string; img: string }>>(
    '/constants/heroes',
    apiKey
  )
  const data: Record<number, HeroInfo> = {}
  for (const h of Object.values(raw)) data[h.id] = { id: h.id, name: h.localized_name, img: CDN + h.img.replace(/\?$/, '') }
  cache.heroes = { at: Date.now(), data }
  saveCache()
  return data
}

interface OdMatch {
  match_id: number
  player_slot: number
  radiant_win: boolean | null
  start_time: number
  duration: number
  hero_id: number
  kills: number
  deaths: number
  assists: number
  /** 1 safe lane, 2 mid, 3 off lane, 4 jungle; null until OpenDota parses the match */
  lane_role?: number | null
  is_roaming?: boolean | null
  last_hits?: number | null
  party_size?: number | null
  lobby_type?: number | null
  /** keyed by player slot; account_id is missing for players with private data */
  heroes?: Record<string, { account_id?: number; hero_id: number }> | null
}

interface OdPlayer {
  profile?: { personaname?: string; avatarmedium?: string; fh_unavailable?: boolean }
  rank_tier?: number | null
  leaderboard_rank?: number | null
}

function didWin(m: OdMatch): boolean {
  const radiant = m.player_slot < 128
  return radiant === !!m.radiant_win
}

/**
 * Core vs support by last hits per minute, then the lane gives the position.
 * 3.5 agreed with the team's net worth order for 97.5% of 320 players in 32 real matches.
 */
export function roleOf(m: OdMatch): Role | null {
  if (m.last_hits == null || !m.duration) return null
  const core = m.last_hits / (m.duration / 60) >= 3.5
  if (m.lane_role == null) return core ? 'core' : 'support'
  if (core) return m.lane_role === 1 ? 'carry' : m.lane_role === 2 ? 'mid' : m.lane_role === 3 ? 'offlane' : 'core'
  return m.lane_role === 1 && !m.is_roaming ? 'hard-support' : 'soft-support'
}

function matesOf(m: OdMatch, me: number): number[] {
  const radiant = m.player_slot < 128
  return Object.entries(m.heroes ?? {})
    .filter(([slot, p]) => Number(slot) < 128 === radiant && p.account_id && p.account_id !== me)
    .map(([, p]) => p.account_id!)
}

/** Consecutive results of the latest matches: 4 = four wins in a row, -3 = three losses. */
export function streakOf(newestFirst: OdMatch[]): number {
  let streak = 0
  for (const m of newestFirst) {
    if (m.radiant_win == null) continue
    const step = didWin(m) ? 1 : -1
    if (streak !== 0 && Math.sign(streak) !== step) break
    streak += step
  }
  return streak
}

/** The most common role in the last 50 matches. Only parsed matches tell the lane, the rest just core / support. */
export function mainRoleOf(newestFirst: OdMatch[]): PlayerStats['mainRole'] {
  const known = newestFirst.slice(0, 50).flatMap((m) => {
    const role = roleOf(m)
    return role ? [{ role, parsed: m.lane_role != null }] : []
  })
  const parsed = known.filter((k) => k.parsed)
  const roles =
    parsed.length >= 5
      ? parsed.map((k) => k.role)
      : known.map((k): Role => (k.role === 'soft-support' || k.role === 'hard-support' || k.role === 'support' ? 'support' : 'core'))
  if (roles.length < 5) return null
  const count = new Map<Role, number>()
  for (const r of roles) count.set(r, (count.get(r) ?? 0) + 1)
  const [role, games] = [...count].sort((a, b) => b[1] - a[1])[0]
  return { role, share: games / roles.length }
}

/** OpenDota numbers Radiant 0-4 and Dire 128-132. */
const slotOf = (playerSlot: number): number => (playerSlot < 128 ? playerSlot : playerSlot - 123)

function toRecent(m: OdMatch): RecentMatch {
  return {
    matchId: m.match_id,
    heroId: m.hero_id,
    win: didWin(m),
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    startTime: m.start_time,
    duration: m.duration,
    role: roleOf(m),
    ranked: m.lobby_type === 7,
    slot: slotOf(m.player_slot)
  }
}

export function computeStats(accountId: number, player: OdPlayer, matches: OdMatch[]): PlayerStats {
  const now = Date.now() / 1000
  const wl = (days: number): WinLoss => {
    const from = now - days * DAY
    const r = { win: 0, lose: 0 }
    for (const m of matches) {
      if (m.start_time < from || m.radiant_win == null) continue
      if (didWin(m)) r.win++
      else r.lose++
    }
    return r
  }

  const heroStats: Record<number, HeroStat> = {}
  for (const m of matches) {
    if (m.radiant_win == null) continue
    const h = (heroStats[m.hero_id] ??= { heroId: m.hero_id, games: 0, win: 0 })
    h.games++
    if (didWin(m)) h.win++
  }
  const topHeroes = Object.values(heroStats)
    .sort((a, b) => b.games - a.games || b.win - a.win)
    .slice(0, 6)

  const newestFirst = [...matches].sort((a, b) => b.start_time - a.start_time)
  const recent = newestFirst.slice(0, HISTORY_PAGE).map(toRecent)

  const month: MonthMatch[] = matches
    .filter((m) => m.start_time >= now - 30 * DAY && m.radiant_win != null)
    .map((m) => ({
      matchId: m.match_id,
      startTime: m.start_time,
      win: didWin(m),
      partySize: m.party_size ?? null,
      mates: matesOf(m, accountId)
    }))

  return {
    accountId,
    name: player.profile?.personaname ?? `#${accountId}`,
    avatar: player.profile?.avatarmedium ?? null,
    rankTier: player.rank_tier ?? null,
    leaderboardRank: player.leaderboard_rank ?? null,
    isPrivate: matches.length === 0 && !!player.profile?.fh_unavailable,
    wl: { d7: wl(7), d30: wl(30), d180: wl(180) },
    topHeroes,
    heroStats,
    streak: streakOf(newestFirst),
    mainRole: mainRoleOf(newestFirst),
    recent,
    month,
    fetchedAt: Date.now()
  }
}

const MATCH_FIELDS = [
  'hero_id', 'start_time', 'player_slot', 'radiant_win', 'kills', 'deaths', 'assists', 'duration',
  'lane_role', 'is_roaming', 'last_hits', 'party_size', 'heroes', 'lobby_type'
]
  .map((f) => `project=${f}`)
  .join('&')

/** Wins and losses of the whole account. */
export function getAllTime(accountId: number, apiKey: string): Promise<WinLoss> {
  return getJson<WinLoss>(`/players/${accountId}/wl`, apiKey)
}

/** The next page of a player's matches after the `offset` newest ones. */
export async function getOlderMatches(accountId: number, offset: number, apiKey: string): Promise<RecentMatch[]> {
  const matches = await getJson<OdMatch[]>(
    `/players/${accountId}/matches?limit=${HISTORY_PAGE}&offset=${offset}&${MATCH_FIELDS}`,
    apiKey
  )
  return matches.map(toRecent)
}

/** 2 requests per player: profile + all matches of the last 180 days (only the fields we need). */
export async function getPlayerStats(accountId: number, apiKey: string, force = false): Promise<PlayerStats> {
  loadCache()
  const cached = cache.players[accountId]
  // Entries cached by versions before 0.5.0 have no `streak`.
  if (!force && cached?.streak !== undefined && Date.now() - cached.fetchedAt < STATS_TTL) return cached

  const [player, matches] = await Promise.all([
    getJson<OdPlayer>(`/players/${accountId}`, apiKey),
    getJson<OdMatch[]>(`/players/${accountId}/matches?date=180&${MATCH_FIELDS}`, apiKey)
  ])
  const stats = computeStats(accountId, player, Array.isArray(matches) ? matches : [])
  cache.players[accountId] = stats
  saveCache()
  return stats
}

interface OdMatchDetails {
  radiant_win: boolean | null
  radiant_score: number | null
  dire_score: number | null
  duration: number
  start_time: number
  players?: {
    account_id?: number | null
    personaname?: string | null
    player_slot: number
    hero_id: number
    kills: number
    deaths: number
    assists: number
  }[]
}

/** Where Valve keeps the replay; null when OpenDota does not know it. */
export async function getReplayUrl(matchId: number, apiKey: string): Promise<string | null> {
  const m = await getJson<{ replay_url?: string | null }>(`/matches/${matchId}`, apiKey)
  return m.replay_url ?? null
}

const matchCache = new Map<number, MatchInfo>()

/** A finished match with its 10 players. */
export async function getMatch(matchId: number, apiKey: string): Promise<MatchInfo> {
  const cached = matchCache.get(matchId)
  if (cached) return cached
  const m = await getJson<OdMatchDetails>(`/matches/${matchId}`, apiKey)
  if (!m.players?.length) throw new Error('OpenDota has no players for it')
  const info: MatchInfo = {
    radiantWin: m.radiant_win,
    radiantScore: m.radiant_score ?? 0,
    direScore: m.dire_score ?? 0,
    duration: m.duration,
    startTime: m.start_time,
    roster: m.players.map((p, i) => ({
      // Anonymous players have no id; a negative one keeps their row without looking up stats.
      accountId: p.account_id && p.account_id !== ANONYMOUS_ID ? p.account_id : -(i + 1),
      team: p.player_slot < 128 ? 0 : 1,
      slot: slotOf(p.player_slot),
      heroId: p.hero_id || null,
      name: p.personaname ?? undefined,
      kda: { kills: p.kills, deaths: p.deaths, assists: p.assists }
    }))
  }
  matchCache.set(matchId, info)
  return info
}
