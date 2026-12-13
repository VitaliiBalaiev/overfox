import { app, BrowserWindow, screen, shell } from 'electron'
import { join } from 'node:path'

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
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'Overfox',
    backgroundColor: '#0d1117',
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: { preload, sandbox: true, contextIsolation: true }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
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
 * Overfox icon / panel (the renderer toggles that via setInteractive).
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
  win.setIgnoreMouseEvents(true, { forward: true })

  screen.on('display-metrics-changed', () => {
    const b = screen.getPrimaryDisplay().bounds
    win.setBounds(b)
  })

  loadPage(win, 'overlay')
  return win
}
