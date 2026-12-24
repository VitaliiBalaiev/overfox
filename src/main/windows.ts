import { app, BrowserWindow, screen, shell } from 'electron'
import { join } from 'node:path'
import type { PanelRect } from '../shared/types'

const preload = join(__dirname, '../preload/index.js')

function loadPage(win: BrowserWindow, page: 'index' | 'overlay'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(`${devUrl}/${page}.html`)
  else void win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

export function iconPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'resources', 'icon.png')
}

/** Normal window: status, settings, diagnostics. Closing it hides to tray. */
export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 1040, // narrower than that the player table does not fit
    minHeight: 560,
    show: false,
    title: 'Overfox',
    backgroundColor: '#0d1117',
    icon: iconPath(),
    autoHideMenuBar: true,
    titleBarStyle: 'hidden', // the page draws its own, see TitleBar.tsx
    webPreferences: { preload, sandbox: true, contextIsolation: true }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('maximize', () => win.webContents.send('window:maximized', true))
  win.on('unmaximize', () => win.webContents.send('window:maximized', false))
  win.on('close', (e) => {
    if (!(app as unknown as { isQuitting?: boolean }).isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })
  loadPage(win, 'index')
  return win
}

/**
 * Transparent, always-on-top window covering the primary display.
 * It is a separate OS window drawn by Windows on top of Dota (Borderless Window mode) —
 * nothing is injected into the game. Mouse clicks pass through it except over the
 * open panel (see OverlayMouse).
 */
export function createOverlayWindow(): BrowserWindow {
  const { bounds } = screen.getPrimaryDisplay()
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: false, // never steals keyboard focus from Dota
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { preload, sandbox: true, contextIsolation: true, backgroundThrottling: false }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true)
  win.setIgnoreMouseEvents(true)

  const fitScreen = (): void => win.setBounds(screen.getPrimaryDisplay().bounds)
  screen.on('display-metrics-changed', fitScreen)
  win.on('closed', () => screen.off('display-metrics-changed', fitScreen))

  loadPage(win, 'overlay')
  return win
}

/**
 * Lets the overlay catch the mouse only while the cursor is over the open panel.
 *
 * Never use setIgnoreMouseEvents(true, { forward: true }) for this: on Windows it installs a
 * system-wide low-level mouse hook in our main thread, so whenever that thread is busy
 * (app start, JSON parsing) the cursor freezes in every program, including the game.
 */
export class OverlayMouse {
  private timer: NodeJS.Timeout | null = null
  private rect: PanelRect | null = null
  private catching = false
  private last = { x: 0, y: 0 }
  /** checks in which the cursor moved over the panel and the page did not notice */
  private missed = 0

  /** `onDead`: the window is under the cursor and catches the mouse, but the page gets no mouse events. */
  constructor(
    private readonly win: BrowserWindow,
    private readonly onDead: () => void
  ) {}

  /** The page got a mouse event. */
  seen(): void {
    this.missed = 0
  }

  setRect(rect: PanelRect | null): void {
    this.rect = rect
  }

  start(): void {
    this.stop()
    this.timer = setInterval(() => this.update(), 30)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.missed = 0
    this.set(false)
  }

  private update(): void {
    if (this.win.isDestroyed()) return this.stop()
    const r = this.rect
    if (!r) return this.set(false)
    const cursor = screen.getCursorScreenPoint()
    const b = this.win.getContentBounds()
    const x = cursor.x - b.x - r.x
    const y = cursor.y - b.y - r.y
    const over = x >= 0 && y >= 0 && x < r.width && y < r.height
    const moved = cursor.x !== this.last.x || cursor.y !== this.last.y
    this.last = cursor
    if (over && this.catching && moved && ++this.missed >= 25) {
      this.missed = 0
      this.onDead()
      return
    }
    this.set(over)
  }

  private set(catching: boolean): void {
    if (catching === this.catching || this.win.isDestroyed()) return
    this.catching = catching
    this.win.setIgnoreMouseEvents(!catching)
  }
}
