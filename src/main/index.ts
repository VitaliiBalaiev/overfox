import { app, BrowserWindow, globalShortcut, ipcMain, Menu, shell, Tray } from 'electron'
import { writeFile } from 'node:fs'
import { join } from 'node:path'
import type { RosterPlayer, RosterSource, Settings } from '../shared/types'
import { findDotaDir, installGsiConfig, isGsiInstalled } from './dota'
import { GsiServer, type GsiUpdate } from './gsi'
import { LogWatcher } from './logWatcher'
import { fetchRealtimeRoster, fetchServerSteamId } from './steamRealtime'
import { ANONYMOUS_ID, getHeroes, getPlayerStats } from './stats'
import { store } from './store'
import { checkForUpdates, initUpdater, installUpdate } from './updater'
import { createMainWindow, createOverlayWindow, iconPath } from './windows'

const STEAM64_BASE = 76561197960265728n

/**
 * OVERFOX_TEST=1: developer test instance that can run next to an installed Overfox —
 * own data folder, GSI port 53099, and it never writes the GSI config into the Dota folder.
 */
const TEST_MODE = process.env.OVERFOX_TEST === '1'
if (TEST_MODE) app.setPath('userData', join(app.getPath('temp'), 'overfox-test'))

if (!app.requestSingleInstanceLock()) {
  app.quit()
}

let mainWin: BrowserWindow | null = null
let overlayWin: BrowserWindow | null = null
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
  s.log(`Склад (${source}): ${merged.map((p) => `${p.accountId}${p.isMe ? '*' : ''}`).join(', ') || 'порожньо'}`)
  s.set({ roster: merged, rosterSource: source })
  void loadStats(merged.map((p) => p.accountId))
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
        s.set({ stats: { ...s.state.stats, [id]: { status: 'ready', data } } })
      } catch (e) {
        s.set({ stats: { ...s.state.stats, [id]: { status: 'error', error: String((e as Error).message ?? e) } } })
      }
    })
  )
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
    s.log('Ручний список порожній — встав ID або посилання на профілі (Dotabuff/OpenDota/STRATZ/Steam)')
    return
  }
  const players = ids.map((accountId, i) => ({
    accountId,
    slot: i,
    team: ids.length === 10 ? ((i < 5 ? 0 : 1) as 0 | 1) : null,
    heroId: null
  }))
  setRoster(players, 'manual')
  s.log(`Завантажено ${ids.length} гравців з ручного списку`)
  togglePanel(true)
}

// ---------------------------------------------------------------- game state

function updateIconVisibility(): void {
  const { phase, settings, panelOpen } = s.state
  const inMatch = phase === 'draft' || phase === 'loading' || phase === 'game' || phase === 'post'
  const iconVisible = inMatch || settings.alwaysShowIcon || panelOpen
  s.set({ iconVisible })
  if (!overlayWin) return
  if (iconVisible || panelOpen) overlayWin.showInactive()
  else overlayWin.hide()
}

function onGsi(u: GsiUpdate): void {
  const prev = { ...s.state } // snapshot: s.set() mutates the state object
  if (u.steamId) mySteamId = u.steamId
  const patch: Partial<typeof prev> = {
    gsiLastEventAt: Date.now(),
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
    s.log(`Нова гра${u.matchId ? `: match ${u.matchId}` : ' (без match id: бот/локальна гра)'} (${u.rawGameState})`)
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

  if (prev.phase !== u.phase) {
    s.log(`Фаза: ${prev.phase} → ${u.phase}`)
    updateIconVisibility()
  }
  scheduleRealtime()
}

/** Steam Web API fallback: works once you are connected to the game server. */
function scheduleRealtime(): void {
  const { phase, settings } = s.state
  const active =
    (phase === 'draft' || phase === 'game' || phase === 'loading') &&
    !!settings.steamApiKey &&
    (!!mySteamId || !!gameServer)
  if (!active) {
    if (realtimeTimer) clearInterval(realtimeTimer)
    realtimeTimer = null
    return
  }
  if (realtimeTimer) return
  void pollRealtime()
  realtimeTimer = setInterval(() => void pollRealtime(), 10000)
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
      s.log(`Steam: знайшов сервер гри ${id}`)
    }
    const rt = await fetchRealtimeRoster(key, gameServer.id)
    if (!rt) {
      if (++realtimeMisses % 6 === 1) s.log(`Steam API: сервер ${gameServer.id} ще не віддає дані гри`)
      return
    }
    realtimeMisses = 0
    if (rt.matchId && s.state.matchId && rt.matchId !== s.state.matchId) {
      s.log(`Steam API: дані іншого матчу (${rt.matchId}), чекаю`)
      return
    }
    if (s.state.rosterSource === 'steam-realtime' || s.state.roster.length < rt.players.length) {
      if (s.state.rosterSource !== 'steam-realtime') s.log(`Steam: отримав склад лобі (${rt.players.length} гравців)`)
      setRoster(rt.players, 'steam-realtime')
    } else {
      mergeHeroes(rt.players)
    }
  } catch (e) {
    s.log(`Steam API: ${(e as Error).message}`)
  }
}

// ---------------------------------------------------------------- panel / hotkey / tray

function togglePanel(open?: boolean): void {
  const next = open ?? !s.state.panelOpen
  s.set({ panelOpen: next })
  updateIconVisibility()
}

function registerHotkey(hotkey: string): void {
  globalShortcut.unregisterAll()
  try {
    const ok = globalShortcut.register(hotkey, () => togglePanel())
    if (!ok) s.log(`Не вдалося зареєструвати гарячу клавішу ${hotkey} (зайнята іншою програмою?)`)
  } catch {
    s.log(`Некоректна гаряча клавіша: ${hotkey}`)
  }
}

function showMain(): void {
  if (!mainWin) return
  mainWin.show()
  mainWin.focus()
}

function buildTray(): void {
  tray = new Tray(iconPath())
  tray.setToolTip('Overfox — Dota 2 stats overlay')
  const menu = Menu.buildFromTemplate([
    { label: 'Відкрити Overfox', click: showMain },
    { label: 'Показати / сховати панель', click: () => togglePanel() },
    { label: 'Перевірити оновлення', click: () => void checkForUpdates() },
    { type: 'separator' },
    {
      label: 'Вийти',
      click: () => {
        ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)
  tray.on('click', showMain)
}

function applyLoginItem(settings: Settings): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: settings.launchOnStartup, args: ['--hidden'] })
}

// ---------------------------------------------------------------- setup

async function setupDota(): Promise<void> {
  const dir = await findDotaDir()
  s.set({ dotaPath: dir })
  if (!dir) {
    s.log('Dota 2 не знайдено. Встанови гру через Steam і перезапусти Overfox.')
    return
  }
  s.log(`Dota 2: ${dir}`)
  if (TEST_MODE) {
    if (s.state.settings.gsiPort !== 53099) s.setSettings({ gsiPort: 53099 })
    s.log('Тестовий режим: GSI конфіг у папку Dota не записується, порт 53099')
  } else if (!isGsiInstalled(dir, s.state.settings)) {
    try {
      installGsiConfig(dir, s.state.settings)
      s.log('Встановлено конфіг Game State Integration (перезапусти Dota, якщо вона відкрита)')
    } catch (e) {
      s.log(`Не вдалося записати GSI конфіг: ${(e as Error).message}`)
    }
  }
  s.set({ gsiInstalled: isGsiInstalled(dir, s.state.settings) })

  logs.removeAllListeners()
  logs.on('roster', (players: RosterPlayer[]) => {
    lastLobbyAt = Date.now()
    const known = new Set(s.state.roster.map((p) => p.accountId))
    const hasNew = players.some((p) => !known.has(p.accountId))
    // Never replace a fuller roster (e.g. from Steam API) with a smaller one from the log.
    if (hasNew && (s.state.rosterSource !== 'steam-realtime' || players.length >= s.state.roster.length)) {
      s.log(`Лог гри: гравців у лобі ${players.length}`)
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
      `Лог гри: сервер ${id}${matchId ? ` (match ${matchId})` : ''}` +
        (s.state.settings.steamApiKey ? '' : ' — додай Steam API ключ, щоб побачити всіх гравців')
    )
    scheduleRealtime()
  })
  logs.start(dir)
  s.set({ consoleLogFound: logs.anyFileExists() })
  setInterval(() => s.set({ consoleLogFound: logs.anyFileExists() }), 10000)
}

function setupIpc(): void {
  ipcMain.handle('state:get', () => s.state)
  ipcMain.on('overlay:interactive', (_e, interactive: boolean) => {
    overlayWin?.setIgnoreMouseEvents(!interactive, { forward: true })
  })
  ipcMain.on('panel:toggle', (_e, open?: boolean) => togglePanel(open))
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => {
    const before = s.state.settings
    s.setSettings(patch)
    const after = s.state.settings
    if (patch.hotkey && patch.hotkey !== before.hotkey) registerHotkey(after.hotkey)
    if (patch.launchOnStartup !== undefined) applyLoginItem(after)
    if (patch.alwaysShowIcon !== undefined) updateIconVisibility()
    if (patch.steamApiKey !== undefined) scheduleRealtime()
  })
  ipcMain.handle('gsi:install', async () => {
    if (!s.state.dotaPath) await setupDota()
    if (!s.state.dotaPath) return
    installGsiConfig(s.state.dotaPath, s.state.settings)
    s.set({ gsiInstalled: true })
    s.log('GSI конфіг перевстановлено')
  })
  ipcMain.handle('manual:load', () => loadManualPlayers())
  ipcMain.handle('stats:refresh', () => loadStats(s.state.roster.map((p) => p.accountId), true))
  ipcMain.handle('update:check', () => checkForUpdates())
  ipcMain.on('update:install', () => installUpdate())
  ipcMain.on('open:external', (_e, url: string) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
  })
  ipcMain.on('main:show', () => showMain())
}

app.on('second-instance', showMain)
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
  overlayWin = createOverlayWindow()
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
  gsi.on('error', (e: Error) => s.log(`GSI сервер: ${e.message}`))
  gsi.start(settings.gsiPort, settings.gsiToken)
  registerHotkey(settings.hotkey)
  applyLoginItem(settings)
  await setupDota()

  getHeroes(settings.openDotaApiKey)
    .then((heroes) => s.set({ heroes }))
    .catch((e) => s.log(`Не вдалося завантажити список героїв: ${e.message}`))

  initUpdater()
  updateIconVisibility()
})
