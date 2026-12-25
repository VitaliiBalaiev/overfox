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
  /** result of this player in a finished match */
  kda?: { kills: number; deaths: number; assists: number }
  /** used a double down token in a finished match */
  doubleDown?: boolean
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
  ranked: boolean
  /** 0-4 Radiant, 5-9 Dire */
  slot: number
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
  /** matches won (positive) or lost (negative) in a row up to now */
  streak: number
  /** role played most often lately, with its share of those games (0-1) */
  mainRole: { role: Role; share: number } | null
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
  /** percent */
  panelScale: number
  /** percent */
  panelOpacity: number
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

/** The user's own profile and last matches */
export interface History {
  status: 'idle' | 'loading' | 'ready'
  error: string | null
  me: PlayerStats | null
  /** all matches of the account that OpenDota knows */
  allTime: WinLoss | null
  /** newest first; grows by 20 with loadMoreHistory */
  games: RecentMatch[]
  hasMore: boolean
}

export interface MatchInfo {
  radiantWin: boolean | null
  radiantScore: number
  direScore: number
  duration: number
  startTime: number
  roster: RosterPlayer[]
}

/** Finished match opened on the Recent games tab; `info` is null while it loads */
export interface ViewedMatch {
  matchId: number
  info: MatchInfo | null
  error: string | null
}

export interface AppState {
  version: string
  dotaPath: string | null
  gsiInstalled: boolean
  gsiLastEventAt: number | null
  /** The GSI config was written in this run and Dota, which reads it only on launch, has not used it yet */
  dotaRestartNeeded: boolean
  consoleLogFound: boolean
  /** Dota's display mode hides the panel; null when unknown */
  exclusiveFullscreen: boolean | null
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
  history: History
  viewedMatch: ViewedMatch | null
  /** match id → slots (0-9) of the players who doubled down; only matches already checked */
  doubleDowns: Record<number, number[]>
  panelOpen: boolean
  settings: Settings
  /** Steam answered that the saved Web API key is not valid */
  steamKeyRejected: boolean
  /** set when settings.json could not be written (settings then live only until restart) */
  settingsError: string | null
  update: UpdateStatus
  logs: string[]
}

export type MainTab = 'match' | 'history' | 'settings' | 'log'

export type WindowAction = 'minimize' | 'maximize' | 'close'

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
  /** the panel received a mouse event, so the overlay window is alive */
  mouseSeen(): void
  togglePanel(open?: boolean): void
  saveSettings(patch: Partial<Settings>): Promise<void>
  installGsi(): Promise<void>
  loadManualPlayers(): Promise<void>
  refreshStats(): Promise<void>
  loadHistory(force?: boolean): Promise<void>
  /** 20 older matches; returns the error text if it failed */
  loadMoreHistory(): Promise<string | null>
  openMatch(matchId: number): Promise<void>
  closeMatch(): void
  checkForUpdates(): Promise<void>
  installUpdate(): void
  openExternal(url: string): void
  showMainWindow(tab?: MainTab): void
  /** buttons of the main window's own title bar */
  windowAction(action: WindowAction): void
  onMaximized(cb: (maximized: boolean) => void): () => void
  /** main window: the tray / overlay asks to switch to a tab */
  onNavigate(cb: (tab: MainTab) => void): () => void
}
