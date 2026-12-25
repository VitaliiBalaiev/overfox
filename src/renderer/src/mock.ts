import type { AppState, HeroInfo, OverfoxApi, PlayerStats, RosterPlayer, StatsEntry } from '../../shared/types'

// Fake data used only when the UI is opened in a regular browser (npm run dev:web) — never in the app.

const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/'
const heroList: [number, string, string][] = [
  [1, 'Anti-Mage', 'antimage'], [2, 'Axe', 'axe'], [5, 'Crystal Maiden', 'crystal_maiden'],
  [8, 'Juggernaut', 'juggernaut'], [11, 'Shadow Fiend', 'nevermore'], [14, 'Pudge', 'pudge'],
  [17, 'Storm Spirit', 'storm_spirit'], [26, 'Lion', 'lion'], [35, 'Sniper', 'sniper'],
  [44, 'Phantom Assassin', 'phantom_assassin'], [74, 'Invoker', 'invoker'], [86, 'Rubick', 'rubick'],
  [104, 'Legion Commander', 'legion_commander'], [106, 'Ember Spirit', 'ember_spirit'], [129, 'Mars', 'mars']
]
const heroes: Record<number, HeroInfo> = Object.fromEntries(
  heroList.map(([id, name, slug]) => [id, { id, name, img: `${CDN}${slug}.png` }])
)

function rnd(seed: number): () => number {
  let x = seed
  return () => ((x = (x * 9301 + 49297) % 233280) / 233280)
}

function fakeStats(accountId: number, i: number): PlayerStats {
  const r = rnd(accountId)
  const ids = heroList.map((h) => h[0])
  const wl = (n: number) => {
    const win = Math.round(n * (0.4 + r() * 0.25))
    return { win, lose: n - win }
  }
  const top = ids
    .slice()
    .sort(() => r() - 0.5)
    .slice(0, 6)
    .map((heroId, k) => {
      const games = 40 - k * 6 + Math.round(r() * 5)
      return { heroId, games, win: Math.round(games * (0.35 + r() * 0.35)) }
    })
  const names = ['MidOrFeed', 'NoobMaster', 'Sh4dow', 'pos5enjoyer', 'ultra_kill', 'Kotyk', 'xXSlarkXx', 'Dendi fan', 'tilted', '[private]']
  return {
    accountId,
    name: names[i] ?? `#${accountId}`,
    avatar: null,
    rankTier: 10 * (1 + (i % 8)) + 1 + (i % 5),
    leaderboardRank: i === 7 ? 1520 : null,
    isPrivate: i === 9,
    wl: { d7: wl(8 + i), d30: wl(40 + i * 3), d180: wl(220 + i * 10) },
    topHeroes: i === 9 ? [] : top,
    heroStats: Object.fromEntries(top.map((h) => [h.heroId, h])),
    streak: [6, 0, -4, 3, 0, -1, 9, -3, 2, 0][i] ?? 0,
    mainRole:
      i === 9 ? null : { role: (['carry', 'hard-support', 'mid', 'soft-support', 'support', 'offlane', 'core', 'offlane', 'carry'] as const)[i], share: 0.45 + i * 0.06 },
    recent:
      i === 9
        ? []
        : Array.from({ length: 12 }, (_, k) => ({
            matchId: 8000000000 + k,
            heroId: ids[Math.floor(r() * ids.length)],
            win: r() > 0.48,
            kills: Math.round(r() * 15),
            deaths: Math.round(r() * 10),
            assists: Math.round(r() * 20),
            startTime: Date.now() / 1000 - k * 9000 - 3000,
            duration: 1800 + Math.round(r() * 1500),
            role: (['carry', 'mid', 'offlane', 'soft-support', 'hard-support', 'core', 'support', null] as const)[k % 8],
            ranked: true,
            slot: 2
          })),
    // Parties: 1000 + 1003, 1001 + 1002, 1005 + 1007 + 1008. 1003 met 1002 once, 1006 (enemy now) played with 1002.
    month: Array.from({ length: 12 }, (_, k) => {
      const party = [[1000, 1003], [1001, 1002], [1005, 1007, 1008]].find((g) => g.includes(accountId)) ?? []
      const met = accountId === 1002 ? (k === 4 ? [1003] : k > 9 ? [1006] : []) : []
      return {
        matchId: 8000000000 + k + (accountId === 1001 || accountId === 1002 ? 0 : 100 * (party[0] ?? accountId)),
        startTime: Date.now() / 1000 - k * 9000 - 3000,
        win: k % 3 !== 0,
        partySize: party.length || 1,
        mates: [...(k < 9 ? party.filter((id) => id !== accountId) : []), ...met]
      }
    }),
    fetchedAt: Date.now()
  }
}

export function createMockApi(): OverfoxApi {
  const roster: RosterPlayer[] = Array.from({ length: 10 }, (_, i) => ({
    accountId: 1000 + i,
    team: (i < 5 ? 0 : 1) as 0 | 1,
    slot: i,
    heroId: [8, 5, 74, 2, 26, 44, 14, 129, 86, 11][i],
    isMe: i === 2
  }))
  const stats: Record<number, StatsEntry> = Object.fromEntries(
    roster.map((p, i) => [p.accountId, i === 4 ? { status: 'loading' } : { status: 'ready', data: fakeStats(p.accountId, i) }])
  )
  let state: AppState = {
    version: '0.0.0-dev',
    dotaPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta\\game\\dota',
    gsiInstalled: true,
    gsiLastEventAt: Date.now(),
    dotaRestartNeeded: false,
    consoleLogFound: false,
    exclusiveFullscreen: false,
    phase: 'draft',
    rawGameState: 'DOTA_GAMERULES_STATE_HERO_SELECTION',
    matchId: '8123456789',
    myAccountId: 1002,
    myHeroId: 74,
    roster,
    rosterSource: 'steam-realtime',
    serverFound: true,
    stats,
    steam: Object.fromEntries(roster.map((p, i) => [p.accountId, { profilePublic: i % 3 !== 1, createdAt: i % 3 === 1 ? null : 1300000000 + i * 40000000, level: i % 3 === 1 ? null : 10 + i * 7, dotaHours: i % 3 === 1 ? null : i === 9 ? 210 : 1500 + i * 900, dotaHours2w: i % 3 === 1 ? null : 12 }])),
    heroes,
    history: { status: 'ready', error: null, me: fakeStats(1002, 2), allTime: { win: 1874, lose: 1790 }, games: fakeStats(1002, 2).recent, hasMore: true },
    viewedMatch: null,
    doubleDowns: Object.fromEntries(fakeStats(1002, 2).recent.map((m, i) => [m.matchId, i % 4 === 1 ? [2, 6] : []])),
    panelOpen: true,
    settings: {
      hotkey: 'Alt+Shift+D',
      steamApiKey: '',
      openDotaApiKey: '',
      launchOnStartup: false,
      manualPlayers: '',
      panelScale: 100,
      panelOpacity: 100,
      gsiPort: 53000,
      gsiToken: 'dev'
    },
    steamKeyRejected: false,
    settingsError: null,
    update: { state: 'none' },
    logs: ['12:00:00  Mock mode — UI preview with fake data']
  }
  const listeners = new Set<(s: AppState) => void>()
  const set = (patch: Partial<AppState>) => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l(state))
  }
  return {
    getState: async () => state,
    onState: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    setPanelRect: () => {},
    mouseSeen: () => {},
    togglePanel: (open) => set({ panelOpen: open ?? !state.panelOpen }),
    saveSettings: async (patch) => set({ settings: { ...state.settings, ...patch } }),
    installGsi: async () => {},
    loadManualPlayers: async () => {},
    refreshStats: async () => {},
    loadHistory: async () => {},
    loadMoreHistory: async () => new Promise((r) => setTimeout(() => r('OpenDota 500'), 800)),
    openMatch: async (matchId) =>
      set({
        viewedMatch: {
          matchId,
          error: null,
          info: {
            radiantWin: true, radiantScore: 41, direScore: 28, duration: 2310, startTime: Date.now() / 1000 - 9000,
            roster: roster.map((p, i) => ({ ...p, accountId: i === 6 ? -7 : p.accountId, kda: { kills: 12 - i, deaths: i, assists: 10 + i } }))
          }
        }
      }),
    closeMatch: () => set({ viewedMatch: null }),
    checkForUpdates: async () => set({ update: { state: 'none' } }),
    installUpdate: () => {},
    openExternal: (url) => window.open(url, '_blank'),
    showMainWindow: () => {},
    windowAction: () => {},
    onMaximized: () => () => {},
    onNavigate: () => () => {}
  }
}
