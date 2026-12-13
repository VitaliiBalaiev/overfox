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
    s.log(`Знайдено оновлення ${i.version}, завантажую…`)
  })
  autoUpdater.on('update-not-available', () => s.set({ update: { state: 'none' } }))
  autoUpdater.on('download-progress', (p) =>
    s.set({ update: { state: 'downloading', percent: Math.round(p.percent) } })
  )
  autoUpdater.on('update-downloaded', (i) => {
    s.set({ update: { state: 'ready', version: i.version } })
    s.log(`Оновлення ${i.version} готове — встановиться при перезапуску`)
  })
  autoUpdater.on('error', (e) => s.set({ update: { state: 'error', message: String(e?.message ?? e) } }))

  void checkForUpdates()
  setInterval(() => void checkForUpdates(), 3 * 60 * 60 * 1000)
}

export async function checkForUpdates(): Promise<void> {
  if (!app.isPackaged) {
    store().set({ update: { state: 'error', message: 'Оновлення працюють лише у встановленій версії' } })
    return
  }
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    store().set({ update: { state: 'error', message: String((e as Error).message ?? e) } })
  }
}

export function installUpdate(): void {
  ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
  autoUpdater.quitAndInstall(true, true)
}
