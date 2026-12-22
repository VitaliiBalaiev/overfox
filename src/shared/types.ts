// Types shared between the main process, preload and renderer.

export type GamePhase =
  | 'idle' // Dota not running or no GSI events
  | 'menu' // in main menu / searching
  | 'draft' // hero selection / strategy time
  | 'loading'
  | 'game' // pre-game or game in progress
  | 'post' // post game

export type RosterSource = 'console-log' | 'steam-realtime' | 'manual' | 'none'

export interface RosterPlayer {
  accountId: number
  /** 0 = Radiant, 1 = Dire, null = unknown */
  team: 0 | 1 | null
  slot: number | null
  heroId: number | null
  name?: string
  isMe?: boolean
}

export interface WinLoss {
  win: number
  lose: number
}

export interface HeroStat {
  heroId: number
  games: number
  win: number
}

/** 'core' / 'support' when the match is not parsed yet and the lane is unknown */
export type Role = 'carry' | 'mid' | 'offlane' | 'soft-support' | 'hard-support' | 'core' | 'support'

/** One match of the last 30 days, kept only to find out who plays together */
export interface MonthMatch {
  matchId: number
  startTime: number
  win: boolean
  partySize: number | null
  /** account ids on the same team (players with private data are missing) */
  mates: number[]
}

export interface RecentMatch {
  matchId: number
  heroId: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  startTime: number
  duration: number
  role: Role | null
}

export interface PlayerStats {
  accountId: number
  name: string
  avatar: string | null
  rankTier: number | null
  leaderboardRank: number | null
  isPrivate: boolean
  wl: { d7: WinLoss; d30: WinLoss; d180: WinLoss }
  topHeroes: HeroStat[] // last 180 days, sorted by games
  heroStats: Record<number, HeroStat> // all heroes, last 180 days
  recent: RecentMatch[]
  month: MonthMatch[] // last 30 days
  fetchedAt: number
}

export type StatsEntry =
  | { status: 'loading' }
  | { status: 'ready'; data: PlayerStats }
  | { status: 'error'; error: string }

/** Public Steam profile facts — available even when Dota match data is private. */
export interface SteamInfo {
  profilePublic: boolean
  /** unix seconds */
  createdAt: number | null
  level: number | null
  dotaHours: number | null
  dotaHours2w: number | null
}

export interface HeroInfo {
  id: number
  name: string
  img: string
}

export interface Settings {
  hotkey: string
  steamApiKey: string
  openDotaApiKey: string
  launchOnStartup: boolean
  manualPlayers: string
  gsiPort: number
  gsiToken: string
}

export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'none' }
  | { state: 'error'; message: string }

export interface AppState {
  version: string
  dotaPath: string | null
  gsiInstalled: boolean
  gsiLastEventAt: number | null
  consoleLogFound: boolean
  phase: GamePhase
  rawGameState: string | null
  matchId: string | null
  myAccountId: number | null
  myHeroId: number | null
  roster: RosterPlayer[]
  rosterSource: RosterSource
  /** we know which game server we are on (so Steam API could list all players) */
  serverFound: boolean
  stats: Record<number, StatsEntry>
  steam: Record<number, SteamInfo>
  heroes: Record<number, HeroInfo>
  panelOpen: boolean
  settings: Settings
  /** set when settings.json could not be written (settings then live only until restart) */
  settingsError: string | null
  update: UpdateStatus
  logs: string[]
}

export type MainTab = 'match' | 'settings' | 'log'

export interface PanelRect {
  x: number
  y: number
  width: number
  height: number
}

export interface OverfoxApi {
  getState(): Promise<AppState>
  onState(cb: (s: AppState) => void): () => void
  /** where the open panel is, in overlay window coordinates; null when it is closed */
  setPanelRect(rect: PanelRect | null): void
  togglePanel(open?: boolean): void
  saveSettings(patch: Partial<Settings>): Promise<void>
  installGsi(): Promise<void>
  loadManualPlayers(): Promise<void>
  refreshStats(): Promise<void>
  checkForUpdates(): Promise<void>
  installUpdate(): void
  openExternal(url: string): void
  showMainWindow(tab?: MainTab): void
  /** main window: the tray / overlay asks to switch to a tab */
  onNavigate(cb: (tab: MainTab) => void): () => void
}
