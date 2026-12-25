import { app, BrowserWindow, globalShortcut, ipcMain, type IpcMainEvent, Menu, shell, Tray } from 'electron'
import { writeFile } from 'node:fs'
import { join } from 'node:path'
import type { MainTab, WindowAction, PanelRect, RosterPlayer, RosterSource, Settings } from '../shared/types'
import { findDotaDir, findSteamAccountId, installGsiConfig, isExclusiveFullscreen, isGsiInstalled } from './dota'
import { checkDoubleDowns, loadDoubleDownCache } from './doubleDown'
import { GsiServer, type GsiUpdate } from './gsi'
import { LogWatcher } from './logWatcher'
import { checkSteamKey, fetchRealtimeRoster, fetchServerSteamId, getSteamInfo, SteamKeyError } from './steamRealtime'
import { ANONYMOUS_ID, HISTORY_PAGE, getAllTime, getHeroes, getMatch, getOlderMatches, getPlayerStats } from './stats'
import { store } from './store'
import { checkForUpdates, initUpdater, installUpdate } from './updater'
import { createMainWindow, createOverlayWindow, iconPath, OverlayMouse } from './windows'

const STEAM64_BASE = 76561197960265728n

/**
 * OVERFOX_TEST=1: developer test instance that can run next to an installed Overfox —
 * own data folder, GSI port 53099, and it never writes the GSI config into the Dota folder.
 */
const TEST_MODE = process.env.OVERFOX_TEST === '1'
/** OVERFOX_DEMO=1 (with OVERFOX_TEST=1): shows my last finished match in the panel as if it were live. */
const DEMO = TEST_MODE && process.env.OVERFOX_DEMO === '1'
if (TEST_MODE) app.setPath('userData', join(app.getPath('temp'), 'overfox-test'))

// Already running (the shortcut was clicked again): that instance shows its window, see 'second-instance'.
// exit() and not quit(): quit() would first let this copy go through the whole startup below.
if (!app.requestSingleInstanceLock()) app.exit(0)

let mainWin: BrowserWindow | null = null
let overlayWin: BrowserWindow | null = null
let overlayMouse: OverlayMouse | null = null
let tray: Tray | null = null
const gsi = new GsiServer()
const logs = new LogWatcher()
let mySteamId: string | null = null
let realtimeTimer: NodeJS.Timeout | null = null
/** Game server we are connected to (from console.log or Steam), used for GetRealtimeStats. */
let gameServer: { id: string; matchId: string | null; at: number } | null = null
let myTeam: 0 | 1 | null = null
let lastLobbyAt = 0

const s = store()

// ---------------------------------------------------------------- roster & stats

function setRoster(players: RosterPlayer[], source: RosterSource): void {
  const { myAccountId, myHeroId } = s.state
  const seen = new Set<number>()
  const merged: RosterPlayer[] = []
  for (const p of players) {
    if (!p.accountId || p.accountId === ANONYMOUS_ID || seen.has(p.accountId)) continue
    seen.add(p.accountId)
    const isMe = p.accountId === myAccountId
    merged.push({ ...p, isMe, heroId: p.heroId ?? (isMe ? myHeroId : null) })
  }
  if (myAccountId && !seen.has(myAccountId) && source !== 'manual') {
    merged.unshift({ accountId: myAccountId, team: myTeam, slot: null, heroId: myHeroId, isMe: true })
  }
  for (const p of merged) if (p.isMe && p.team == null) p.team = myTeam
  s.log(`Roster (${source}): ${merged.map((p) => `${p.accountId}${p.isMe ? '*' : ''}`).join(', ') || 'empty'}`)
  s.set({ roster: merged, rosterSource: source })
  pruneStats()
  void loadStats(merged.map((p) => p.accountId))
  void loadSteamInfo(merged.map((p) => p.accountId))
}

/** Steam account age, Steam level and Dota hours — available even when Dota match data is private. */
async function loadSteamInfo(ids: number[]): Promise<void> {
  const key = s.state.settings.steamApiKey
  const missing = ids.filter((id) => !s.state.steam[id])
  if (!key || missing.length === 0) return
  try {
    const info = await getSteamInfo(key, missing)
    s.set({ steam: { ...s.state.steam, ...info } })
  } catch (e) {
    s.log(`Steam profiles: ${(e as Error).message}`)
  }
}

/** Updates heroes/names from another source without dropping players we already know. */
function mergeHeroes(players: RosterPlayer[]): void {
  const byId = new Map(players.map((p) => [p.accountId, p]))
  let changed = false
  const roster = s.state.roster.map((p) => {
    const n = byId.get(p.accountId)
    if (!n) return p
    const next = { ...p, heroId: n.heroId ?? p.heroId, team: p.team ?? n.team, name: n.name ?? p.name }
    if (next.heroId !== p.heroId || next.team !== p.team || next.name !== p.name) changed = true
    return next
  })
  if (changed) s.set({ roster })
}

/** Makes sure our own row is shown during a game even when no lobby source worked. */
function ensureMe(): void {
  const { myAccountId, roster, rosterSource } = s.state
  if (!myAccountId || rosterSource === 'manual') return
  if (roster.some((p) => p.accountId === myAccountId)) return
  setRoster(roster, rosterSource)
}

async function loadStats(ids: number[], force = false): Promise<void> {
  const key = s.state.settings.openDotaApiKey
  await Promise.all(
    ids.map(async (id) => {
      const existing = s.state.stats[id]
      if (!force && existing && existing.status !== 'error') return
      s.set({ stats: { ...s.state.stats, [id]: { status: 'loading' } } })
      try {
        const data = await getPlayerStats(id, key, force)
        if (!s.state.stats[id]) return // no longer on screen, see pruneStats
        s.set({ stats: { ...s.state.stats, [id]: { status: 'ready', data } } })
      } catch (e) {
        if (!s.state.stats[id]) return
        s.set({ stats: { ...s.state.stats, [id]: { status: 'error', error: String((e as Error).message ?? e) } } })
      }
    })
  )
}

/** The whole state goes to the windows on every change, so keep stats only for players on screen. */
function pruneStats(): void {
  const shown = new Set([...s.state.roster, ...(s.state.viewedMatch?.info?.roster ?? [])].map((p) => p.accountId))
  s.set({ stats: Object.fromEntries(Object.entries(s.state.stats).filter(([id]) => shown.has(Number(id)))) })
}

// ---------------------------------------------------------------- my recent matches

let historyAt = 0

/** Only ranked matches can be doubled. Replays are not downloaded while Dota is in a match. */
function checkHistoryDoubleDowns({ first, retryNow }: { first?: number; retryNow?: boolean } = {}): void {
  const ranked = s.state.history.games.filter((m) => m.ranked)
  ranked.sort((a, b) => Number(b.matchId === first) - Number(a.matchId === first))
  void checkDoubleDowns(ranked, () => !DEMO && ['draft', 'loading', 'game'].includes(s.state.phase), retryNow)
}

async function loadHistory(force = false): Promise<void> {
  if (s.state.history.status === 'loading') return
  if (!force && Date.now() - historyAt < 2 * 60_000) return checkHistoryDoubleDowns()
  s.set({ history: { ...s.state.history, status: 'loading', error: null } })
  try {
    if (!s.state.myAccountId) s.set({ myAccountId: await findSteamAccountId() })
    const me = s.state.myAccountId
    if (!me) throw new Error('Sign in to Steam first, so Overfox knows whose matches to show')
    const key = s.state.settings.openDotaApiKey
    const [stats, allTime] = await Promise.all([getPlayerStats(me, key, true), getAllTime(me, key).catch(() => null)])
    historyAt = Date.now()
    // Keep the older matches already loaded, unless there would be a gap before them.
    const before = s.state.history.me?.accountId === me ? s.state.history.games : []
    const older = before.filter((g) => !stats.recent.some((r) => r.matchId === g.matchId))
    const games = older.length < before.length ? [...stats.recent, ...older] : stats.recent
    const hasMore = allTime ? games.length < allTime.win + allTime.lose : games.length >= HISTORY_PAGE
    s.set({ history: { status: 'ready', error: null, me: stats, allTime, games, hasMore } })
    checkHistoryDoubleDowns({ retryNow: force })
  } catch (e) {
    s.set({ history: { ...s.state.history, status: 'ready', error: (e as Error).message } })
  }
}

let loadingMore = false

/** Adds the next 20 older matches to the list. Only on the user's click. */
async function loadMoreHistory(): Promise<string | null> {
  const { me } = s.state.history
  if (!me || loadingMore) return null
  loadingMore = true
  try {
    const page = await getOlderMatches(me.accountId, s.state.history.games.length, s.state.settings.openDotaApiKey)
    const { games } = s.state.history
    // A match finished meanwhile shifts the pages, so one may come twice.
    const added = page.filter((m) => !games.some((g) => g.matchId === m.matchId))
    s.set({ history: { ...s.state.history, games: [...games, ...added], hasMore: page.length === HISTORY_PAGE } })
    checkHistoryDoubleDowns()
    return null
  } catch (e) {
    return (e as Error).message
  } finally {
    loadingMore = false
  }
}

/** Opens a finished match: same stats for its players as in a live game. */
async function openMatch(matchId: number): Promise<void> {
  s.set({ viewedMatch: { matchId, info: null, error: null } })
  const isCurrent = (): boolean => s.state.viewedMatch?.matchId === matchId
  checkHistoryDoubleDowns({ first: matchId })
  try {
    const raw = await getMatch(matchId, s.state.settings.openDotaApiKey)
    if (!isCurrent()) return
    const info = { ...raw, roster: raw.roster.map((p) => ({ ...p, isMe: p.accountId === s.state.myAccountId })) }
    s.set({ viewedMatch: { matchId, info, error: null } })
    pruneStats()
    const ids = info.roster.map((p) => p.accountId).filter((id) => id > 0)
    void loadSteamInfo(ids)
    await loadStats(ids)
  } catch (e) {
    if (isCurrent()) s.set({ viewedMatch: { matchId, info: null, error: (e as Error).message } })
  }
}

async function startDemo(): Promise<void> {
  await loadHistory()
  const last = s.state.history.me?.recent[0]
  if (!last) return s.log(`Demo: no finished match to show (${s.state.history.error ?? 'empty history'})`)
  const match = await getMatch(last.matchId, s.state.settings.openDotaApiKey)
  const roster = match.roster.map(({ kda: _kda, ...p }) => ({ ...p, isMe: p.accountId === s.state.myAccountId }))
  s.log(`Demo: match ${last.matchId} shown as a live game`)
  s.set({ phase: 'game', matchId: String(last.matchId), roster, rosterSource: 'steam-realtime' })
  pruneStats()
  togglePanel(true)
  await loadStats(roster.map((p) => p.accountId).filter((id) => id > 0))
}

function parseManualPlayers(text: string): number[] {
  const ids: number[] = []
  for (const token of text.split(/[\s,;]+/)) {
    if (!token) continue
    const m = token.match(/(?:players|profiles)\/(\d+)/) ?? token.match(/^(\d+)$/)
    if (!m) continue
    let n = BigInt(m[1])
    if (n > STEAM64_BASE) n -= STEAM64_BASE
    const id = Number(n)
    if (id > 0 && id !== ANONYMOUS_ID && !ids.includes(id)) ids.push(id)
  }
  return ids.slice(0, 10)
}

function loadManualPlayers(): void {
  const ids = parseManualPlayers(s.state.settings.manualPlayers)
  if (ids.length === 0) {
    s.log('Manual list is empty — paste account IDs or profile links (Dotabuff/OpenDota/STRATZ/Steam)')
    return
  }
  const players = ids.map((accountId, i) => ({
    accountId,
    slot: i,
    team: ids.length === 10 ? ((i < 5 ? 0 : 1) as 0 | 1) : null,
    heroId: null
  }))
  setRoster(players, 'manual')
  s.log(`Loaded ${ids.length} players from the manual list`)
}

// ---------------------------------------------------------------- game state

function onGsi(u: GsiUpdate): void {
  const prev = { ...s.state } // snapshot: s.set() mutates the state object
  if (u.steamId) mySteamId = u.steamId
  const patch: Partial<typeof prev> = {
    gsiLastEventAt: Date.now(),
    dotaRestartNeeded: false,
    phase: u.phase,
    rawGameState: u.rawGameState,
    myAccountId: u.accountId ?? prev.myAccountId,
    myHeroId: u.heroId ?? (u.phase === 'menu' ? null : prev.myHeroId)
  }
  if (u.team !== null) myTeam = u.team
  const inGame = (p: string): boolean => p === 'loading' || p === 'draft' || p === 'game'
  // A new game starts when we leave the menu, or when Dota reports a different match id.
  // Bot / local games have no match id, so the phase change is the reliable signal.
  const enteredGame = inGame(u.phase) && !inGame(prev.phase) && prev.phase !== 'post'
  const newMatchId = !!u.matchId && u.matchId !== prev.matchId
  if (newMatchId) patch.matchId = u.matchId
  else if (enteredGame) patch.matchId = null
  s.set(patch)

  // Back in the menu: whatever the logs report from now on belongs to the next game.
  if (u.phase === 'menu' && prev.phase !== 'menu') {
    lastLobbyAt = 0
    if (gameServer && gameServer.at < Date.now() - 5000) gameServer = null
  }

  if (newMatchId || enteredGame) {
    s.log(`New game${u.matchId ? `: match ${u.matchId}` : ' (no match id: bot/local game)'} (${u.rawGameState})`)
    // The log announces the server a few seconds BEFORE GSI reports the new match — keep it
    // unless it is known to belong to a different match.
    if (gameServer?.matchId && u.matchId && gameServer.matchId !== u.matchId) gameServer = null
    if (lastLobbyAt === 0 || s.state.rosterSource === 'manual') setRoster([], 'none')
  }
  s.set({ serverFound: !!gameServer })
  if (inGame(u.phase) || u.phase === 'post') ensureMe()
  if (u.heroId && u.heroId !== prev.myHeroId) {
    s.set({ roster: s.state.roster.map((p) => (p.isMe ? { ...p, heroId: u.heroId } : p)) })
  }
  if (u.team !== null && s.state.roster.some((p) => p.isMe && p.team !== u.team)) {
    s.set({ roster: s.state.roster.map((p) => (p.isMe ? { ...p, team: u.team } : p)) })
  }

  if (prev.phase !== u.phase) s.log(`Phase: ${prev.phase} → ${u.phase}`)
  scheduleRealtime()
}

/** Steam Web API: lists all players once we know the game server. */
function scheduleRealtime(): void {
  const { phase, settings } = s.state
  const active =
    (phase === 'draft' || phase === 'game' || phase === 'loading') &&
    !!settings.steamApiKey &&
    (!!mySteamId || !!gameServer)
  if (!active) {
    if (realtimeTimer) clearTimeout(realtimeTimer)
    realtimeTimer = null
    return
  }
  if (realtimeTimer) return
  // Valve publishes live match data with the ~2 minute spectator delay, so it usually shows up
  // near the end of the draft. Poll fast until we have the lobby, then slowly for hero updates.
  // `generation` stops an old loop when polling is stopped and started again while a request runs.
  const generation = ++realtimeGeneration
  const run = (): void => {
    void pollRealtime().finally(() => {
      if (generation !== realtimeGeneration || realtimeTimer === null) return
      const haveLobby = s.state.rosterSource === 'steam-realtime'
      realtimeTimer = setTimeout(run, haveLobby ? 10000 : 3000)
    })
  }
  realtimeTimer = setTimeout(run, 0)
}
let realtimeGeneration = 0

/** Tells the user right away that the key is wrong, instead of waiting for a match that never loads. */
async function verifySteamKey(): Promise<void> {
  const key = s.state.settings.steamApiKey
  if (!key) return s.set({ steamKeyRejected: false })
  try {
    await checkSteamKey(key)
    if (key === s.state.settings.steamApiKey) s.set({ steamKeyRejected: false })
  } catch (e) {
    if (e instanceof SteamKeyError && key === s.state.settings.steamApiKey) onKeyRejected()
  }
}

function onKeyRejected(): void {
  if (!s.state.steamKeyRejected) s.log('Steam rejected the Web API key: copy it again from steamcommunity.com/dev/apikey')
  s.set({ steamKeyRejected: true })
}

let realtimeMisses = 0
async function pollRealtime(): Promise<void> {
  const key = s.state.settings.steamApiKey
  if (!key) return
  try {
    if (!gameServer) {
      // Fallback when the log has no server line: ask Steam where we are playing
      // (needs a public Steam profile with public "Game details").
      if (!mySteamId) return
      const id = await fetchServerSteamId(key, mySteamId)
      if (!id) return
      gameServer = { id, matchId: s.state.matchId, at: Date.now() }
      s.set({ serverFound: true })
      s.log(`Steam: found game server ${id}`)
    }
    const rt = await fetchRealtimeRoster(key, gameServer.id)
    if (!rt) {
      if (++realtimeMisses % 20 === 1) s.log(`Steam API: server ${gameServer.id} has no live data yet`)
      return
    }
    realtimeMisses = 0
    if (rt.matchId && s.state.matchId && rt.matchId !== s.state.matchId) {
      s.log(`Steam API: data belongs to another match (${rt.matchId}), waiting`)
      return
    }
    const sameIds =
      s.state.roster.length === rt.players.length && rt.players.every((p) => s.state.roster.some((r) => r.accountId === p.accountId))
    if (s.state.rosterSource === 'steam-realtime' && sameIds) {
      mergeHeroes(rt.players) // only heroes / names change during the game
    } else if (s.state.rosterSource === 'steam-realtime' || s.state.roster.length < rt.players.length) {
      if (s.state.rosterSource !== 'steam-realtime') s.log(`Steam: got the lobby (${rt.players.length} players)`)
      setRoster(rt.players, 'steam-realtime')
    } else {
      mergeHeroes(rt.players)
    }
  } catch (e) {
    if (e instanceof SteamKeyError) return onKeyRejected()
    s.log(`Steam API: ${(e as Error).message}`)
  }
}

// ---------------------------------------------------------------- panel / hotkey / tray

/**
 * The overlay window is visible only while the panel is open (hotkey / tray).
 * Closing forces click-through back on: a transparent full-screen window that still
 * catches the mouse would swallow game clicks.
 */
function togglePanel(open?: boolean): void {
  const next = open ?? !s.state.panelOpen
  s.set({ panelOpen: next })
  if (!overlayWin || overlayWin.isDestroyed()) return
  if (next) {
    overlayWin.showInactive()
    overlayWin.setAlwaysOnTop(true, 'screen-saver')
    overlayMouse?.start()
  } else {
    overlayMouse?.stop()
    overlayWin.hide()
  }
}

/**
 * Seen in practice: a running overlay window stops getting mouse events (no clicks, no close button)
 * until Overfox is restarted. The cause is unknown, so replace the window when it happens.
 */
let overlayRepairs = 0
function repairOverlay(): void {
  if (overlayRepairs >= 3) return
  overlayRepairs++
  s.log(`The panel gets no mouse events, recreating its window (attempt ${overlayRepairs})`)
  const old = overlayWin
  overlayMouse?.stop()
  openOverlayWindow()
  const fresh = overlayWin!
  fresh.webContents.once('did-finish-load', () => {
    if (s.state.panelOpen) {
      fresh.showInactive()
      fresh.setAlwaysOnTop(true, 'screen-saver')
      overlayMouse?.start()
    }
    if (old && !old.isDestroyed()) old.destroy()
  })
}

function openOverlayWindow(): void {
  overlayWin = createOverlayWindow()
  overlayMouse = new OverlayMouse(overlayWin, repairOverlay)
}

function registerHotkey(hotkey: string): void {
  globalShortcut.unregisterAll()
  try {
    const ok = globalShortcut.register(hotkey, () => togglePanel())
    if (!ok) s.log(`Could not register hotkey ${hotkey} (used by another program?)`)
  } catch {
    s.log(`Invalid hotkey: ${hotkey}`)
  }
}

function showMain(tab?: MainTab): void {
  if (!mainWin) return
  mainWin.show()
  mainWin.focus()
  if (tab) mainWin.webContents.send('nav', tab)
}

function buildTray(): void {
  tray = new Tray(iconPath())
  tray.setToolTip('Overfox — Dota 2 stats overlay')
  const menu = Menu.buildFromTemplate([
    { label: 'Open Overfox', click: () => showMain('match') },
    { label: 'Show / hide panel', click: () => togglePanel() },
    { label: 'Settings', click: () => showMain('settings') },
    { label: 'Check for updates', click: () => void checkForUpdates() },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => showMain())
}

function applyLoginItem(settings: Settings): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: settings.launchOnStartup, args: ['--hidden'] })
}

// ---------------------------------------------------------------- setup

/** Another program may hold our port: Dota then has to be told the new one through its config, see setupDota. */
async function startGsi(): Promise<void> {
  if (TEST_MODE) s.setSettings({ gsiPort: 53099 })
  const { gsiPort, gsiToken } = s.state.settings
  try {
    const port = await gsi.start(gsiPort, gsiToken)
    if (port === gsiPort) return
    s.log(`Port ${gsiPort} is used by another program, using ${port} instead`)
    s.setSettings({ gsiPort: port })
  } catch {
    s.log('No free port for the data from Dota: live matches will not work')
  }
}

function writeGsiConfig(dir: string): void {
  installGsiConfig(dir, s.state.settings)
  s.set({ gsiInstalled: true, dotaRestartNeeded: !s.state.gsiLastEventAt })
}

async function setupDota(): Promise<void> {
  const dir = await findDotaDir()
  s.set({ dotaPath: dir })
  if (!dir) {
    s.log('Dota 2 not found. Install it via Steam and restart Overfox.')
    return
  }
  s.log(`Dota 2: ${dir}`)
  if (TEST_MODE) {
    s.log('Test mode: GSI config is not written to the Dota folder')
  } else if (!isGsiInstalled(dir, s.state.settings)) {
    try {
      writeGsiConfig(dir)
      s.log('Installed the Game State Integration config (restart Dota if it is running)')
    } catch (e) {
      s.log(`Could not write the GSI config: ${(e as Error).message}`)
    }
  }
  s.set({ gsiInstalled: TEST_MODE || isGsiInstalled(dir, s.state.settings) })

  logs.removeAllListeners()
  logs.on('roster', (players: RosterPlayer[]) => {
    lastLobbyAt = Date.now()
    const known = new Set(s.state.roster.map((p) => p.accountId))
    const hasNew = players.some((p) => !known.has(p.accountId))
    // Never replace a fuller roster (e.g. from Steam API) with a smaller one from the log.
    if (hasNew && (s.state.rosterSource !== 'steam-realtime' || players.length >= s.state.roster.length)) {
      s.log(`Game log: ${players.length} players in the lobby`)
      setRoster(players, 'console-log')
    } else {
      mergeHeroes(players)
    }
  })
  logs.on('server', (id: string, matchId: string | null) => {
    if (id === gameServer?.id) return
    gameServer = { id, matchId, at: Date.now() }
    s.set({ serverFound: true })
    s.log(
      `Game log: server ${id}${matchId ? ` (match ${matchId})` : ''}` +
        (s.state.settings.steamApiKey ? '' : ' — add a Steam Web API key to see all players')
    )
    scheduleRealtime()
  })
  logs.start(dir)
  const checkSetup = async (): Promise<void> =>
    s.set({ consoleLogFound: logs.anyFileExists(), exclusiveFullscreen: await isExclusiveFullscreen() })
  void checkSetup()
  setInterval(() => void checkSetup(), 10000)
}

function setupIpc(): void {
  ipcMain.handle('state:get', () => s.state)
  // Messages of a window that is being replaced do not count.
  const fromOverlay = (e: IpcMainEvent): boolean => e.sender === overlayWin?.webContents
  ipcMain.on('overlay:rect', (e, rect: PanelRect | null) => fromOverlay(e) && overlayMouse?.setRect(rect))
  ipcMain.on('overlay:mouse', (e) => fromOverlay(e) && overlayMouse?.seen())
  ipcMain.on('panel:toggle', (_e, open?: boolean) => togglePanel(open))
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => {
    const before = s.state.settings
    s.setSettings(patch)
    const after = s.state.settings
    if (patch.hotkey && patch.hotkey !== before.hotkey) registerHotkey(after.hotkey)
    if (patch.launchOnStartup !== undefined) applyLoginItem(after)
    if (patch.steamApiKey !== undefined) {
      void verifySteamKey()
      scheduleRealtime()
    }
  })
  ipcMain.handle('gsi:install', async () => {
    if (!s.state.dotaPath) await setupDota()
    if (!s.state.dotaPath || TEST_MODE) return
    writeGsiConfig(s.state.dotaPath)
    s.log('GSI config reinstalled')
  })
  ipcMain.handle('manual:load', () => loadManualPlayers())
  ipcMain.handle('stats:refresh', () => {
    const ids = s.state.roster.map((p) => p.accountId)
    s.set({ steam: {} })
    void loadSteamInfo(ids)
    return loadStats(ids, true)
  })
  ipcMain.handle('history:load', (_e, force?: boolean) => loadHistory(force))
  ipcMain.handle('history:more', () => loadMoreHistory())
  ipcMain.handle('match:open', (_e, matchId: number) => openMatch(Number(matchId)))
  ipcMain.on('match:close', () => {
    s.set({ viewedMatch: null })
    pruneStats()
  })
  ipcMain.handle('update:check', () => checkForUpdates())
  ipcMain.on('update:install', () => installUpdate())
  ipcMain.on('open:external', (_e, url: string) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
  })
  ipcMain.on('window:action', (_e, action: WindowAction) => {
    if (!mainWin) return
    if (action === 'minimize') mainWin.minimize()
    else if (action === 'close') mainWin.close() // hides to the tray
    else if (mainWin.isMaximized()) mainWin.unmaximize()
    else mainWin.maximize()
  })
  ipcMain.on('main:show', (_e, tab?: MainTab) => showMain(tab))
}

app.on('second-instance', () => showMain())
app.on('window-all-closed', () => {
  /* keep running in tray */
})
app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  gsi.stop()
  logs.stop()
})

app.whenReady().then(async () => {
  app.setAppUserModelId('com.overfox.app')
  setupIpc()

  s.on('change', (state) => {
    for (const w of [mainWin, overlayWin]) if (w && !w.isDestroyed()) w.webContents.send('state', state)
  })

  mainWin = createMainWindow()
  openOverlayWindow()
  buildTray()
  if (!process.argv.includes('--hidden')) mainWin.once('ready-to-show', () => mainWin?.show())

  const { settings } = s.state
  let lastRawSave = 0
  gsi.on('update', (u: GsiUpdate, raw: unknown) => {
    onGsi(u)
    // Keep the latest raw payload for diagnostics (token stripped).
    if (Date.now() - lastRawSave > 5000) {
      lastRawSave = Date.now()
      const { auth: _auth, ...rest } = raw as Record<string, unknown>
      writeFile(join(app.getPath('userData'), 'last-gsi.json'), JSON.stringify(rest, null, 2), () => {})
    }
  })
  gsi.on('error', (e: Error) => s.log(`GSI server: ${e.message}`))
  registerHotkey(settings.hotkey)
  applyLoginItem(settings)
  void verifySteamKey()
  await startGsi() // before setupDota, which writes the port into the Dota config
  await setupDota()

  getHeroes(settings.openDotaApiKey)
    .then((heroes) => s.set({ heroes }))
    .catch((e) => s.log(`Could not load the hero list: ${e.message}`))

  loadDoubleDownCache()
  initUpdater()
  if (DEMO) s.set({ update: { state: 'ready', version: '9.9.9' } })
  if (DEMO) startDemo().catch((e) => s.log(`Demo: ${(e as Error).message}`))
})
