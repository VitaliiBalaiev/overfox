import { app } from 'electron'
import { EventEmitter } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { AppState, Settings } from '../shared/types'

const defaultSettings = (): Settings => ({
  hotkey: 'Alt+Shift+D',
  steamApiKey: '',
  openDotaApiKey: '',
  launchOnStartup: false,
  manualPlayers: '',
  panelScale: 100,
  panelOpacity: 100,
  gsiPort: 53000,
  gsiToken: randomBytes(12).toString('hex')
})

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function loadSettings(): Settings {
  const defaults = defaultSettings()
  try {
    const raw = JSON.parse(readFileSync(settingsFile(), 'utf8'))
    delete raw.alwaysShowIcon // removed in 0.2.0
    return { ...defaults, ...raw }
  } catch {
    return defaults
  }
}

class Store extends EventEmitter {
  state: AppState
  private emitTimer: NodeJS.Timeout | null = null

  constructor() {
    super()
    this.state = {
      version: app.getVersion(),
      dotaPath: null,
      gsiInstalled: false,
      gsiLastEventAt: null,
      dotaRestartNeeded: false,
      consoleLogFound: false,
      exclusiveFullscreen: null,
      phase: 'idle',
      rawGameState: null,
      matchId: null,
      myAccountId: null,
      myHeroId: null,
      roster: [],
      rosterSource: 'none',
      serverFound: false,
      stats: {},
      steam: {},
      heroes: {},
      history: { status: 'idle', error: null, me: null, allTime: null, games: [], hasMore: false },
      viewedMatch: null,
      doubleDowns: {},
      panelOpen: false,
      settings: loadSettings(),
      steamKeyRejected: false,
      settingsError: null,
      update: { state: 'idle' },
      logs: []
    }
    this.persistSettings()
    // Start a fresh diagnostics log when it grows past 2 MB.
    try {
      const f = join(app.getPath('userData'), 'overfox.log')
      if (existsSync(f) && statSync(f).size > 2 * 1024 * 1024) writeFileSync(f, '')
    } catch {
      /* ignore */
    }
  }

  set(patch: Partial<AppState>): void {
    Object.assign(this.state, patch)
    this.scheduleEmit()
  }

  setSettings(patch: Partial<Settings>): void {
    this.state.settings = { ...this.state.settings, ...patch }
    this.persistSettings()
    this.scheduleEmit()
    this.emit('settings', this.state.settings)
  }

  log(msg: string): void {
    const line = `${new Date().toLocaleTimeString()}  ${msg}`
    console.log(line)
    try {
      appendFileSync(join(app.getPath('userData'), 'overfox.log'), `${new Date().toISOString()}  ${msg}\n`)
    } catch {
      /* ignore */
    }
    this.state.logs = [...this.state.logs.slice(-199), line]
    this.scheduleEmit()
  }

  /**
   * Writes settings.json via a temp file + rename (no half-written file), retrying once.
   * Failures used to be swallowed silently, so an API key could live only in memory
   * and vanish on restart — now they are logged and shown in the Settings tab.
   */
  private persistSettings(): void {
    const dir = app.getPath('userData')
    const file = settingsFile()
    const data = JSON.stringify(this.state.settings, null, 2)
    let lastError: unknown = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
        const tmp = `${file}.tmp`
        writeFileSync(tmp, data)
        renameSync(tmp, file)
        if (readFileSync(file, 'utf8') !== data) throw new Error('settings.json content did not match after writing')
        if (this.state.settingsError) this.set({ settingsError: null })
        return
      } catch (e) {
        lastError = e
      }
    }
    const msg = `Could not save settings to ${file}: ${(lastError as Error)?.message ?? lastError}`
    this.set({ settingsError: msg })
    this.log(msg)
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emit('change', this.state)
    }, 50)
  }
}

let instance: Store | null = null
export function store(): Store {
  if (!instance) instance = new Store()
  return instance
}
