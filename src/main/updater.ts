import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { store } from './store'

/**
 * Auto-update from GitHub Releases (configured by `publish` in electron-builder.yml).
 * The installed app checks for a newer release on start and every 3 hours,
 * downloads it in the background and installs it on the next restart.
 */
export function initUpdater(): void {
  if (!app.isPackaged) return
  const s = store()
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => s.set({ update: { state: 'checking' } }))
  autoUpdater.on('update-available', (i) => {
    s.set({ update: { state: 'available', version: i.version } })
    s.log(`Update ${i.version} found, downloading…`)
  })
  autoUpdater.on('update-not-available', () => s.set({ update: { state: 'none' } }))
  autoUpdater.on('download-progress', (p) =>
    s.set({ update: { state: 'downloading', percent: Math.round(p.percent) } })
  )
  autoUpdater.on('update-downloaded', (i) => {
    s.set({ update: { state: 'ready', version: i.version } })
    s.log(`Update ${i.version} is ready — it installs on the next restart`)
  })
  autoUpdater.on('error', (e) => s.set({ update: { state: 'error', message: friendlyError(e) } }))

  void checkForUpdates()
  setInterval(() => void checkForUpdates(), 3 * 60 * 60 * 1000)
}

export async function checkForUpdates(): Promise<void> {
  if (!app.isPackaged) {
    store().set({ update: { state: 'error', message: 'Updates work only in the installed app' } })
    return
  }
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    store().set({ update: { state: 'error', message: friendlyError(e) } })
  }
}

function friendlyError(e: unknown): string {
  const msg = String((e as Error)?.message ?? e)
  // GitHub answers 404 for releases of a private repository when no token is sent.
  if (/\b404\b/.test(msg)) return 'no releases available (private repository or no release yet)'
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|net::/.test(msg)) return 'cannot reach GitHub'
  return msg.split('\n')[0]
}

export function installUpdate(): void {
  if (!app.isPackaged) return
  ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
  autoUpdater.quitAndInstall(true, true)
}
