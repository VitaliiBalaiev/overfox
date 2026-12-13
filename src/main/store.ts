import { app } from 'electron'
import { EventEmitter } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { AppState, Settings } from '../shared/types'

const defaultSettings = (): Settings => ({
  hotkey: 'Alt+Shift+D',
  steamApiKey: '',
  openDotaApiKey: '',
  launchOnStartup: false,
  alwaysShowIcon: false,
  manualPlayers: '',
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
      consoleLogFound: false,
      phase: 'idle',
      rawGameState: null,
      matchId: null,
      myAccountId: null,
      myHeroId: null,
      roster: [],
      rosterSource: 'none',
      serverFound: false,
      stats: {},
      heroes: {},
      panelOpen: false,
      iconVisible: false,
      settings: loadSettings(),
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

  private persistSettings(): void {
    try {
      const dir = app.getPath('userData')
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      writeFileSync(settingsFile(), JSON.stringify(this.state.settings, null, 2))
    } catch (e) {
      console.error('Failed to save settings', e)
    }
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
