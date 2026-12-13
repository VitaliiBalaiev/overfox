import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, OverfoxApi, Settings } from '../shared/types'

const api: OverfoxApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => {
    const listener = (_e: unknown, s: AppState): void => cb(s)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  setInteractive: (interactive) => ipcRenderer.send('overlay:interactive', interactive),
  togglePanel: (open) => ipcRenderer.send('panel:toggle', open),
  saveSettings: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:save', patch),
  installGsi: () => ipcRenderer.invoke('gsi:install'),
  loadManualPlayers: () => ipcRenderer.invoke('manual:load'),
  refreshStats: () => ipcRenderer.invoke('stats:refresh'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  showMainWindow: () => ipcRenderer.send('main:show')
}

contextBridge.exposeInMainWorld('overfox', api)
