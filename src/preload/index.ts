import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, MainTab, OverfoxApi, Settings } from '../shared/types'

const api: OverfoxApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => {
    const listener = (_e: unknown, s: AppState): void => cb(s)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  setPanelRect: (rect) => ipcRenderer.send('overlay:rect', rect),
  mouseSeen: () => ipcRenderer.send('overlay:mouse'),
  togglePanel: (open) => ipcRenderer.send('panel:toggle', open),
  saveSettings: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:save', patch),
  installGsi: () => ipcRenderer.invoke('gsi:install'),
  loadManualPlayers: () => ipcRenderer.invoke('manual:load'),
  refreshStats: () => ipcRenderer.invoke('stats:refresh'),
  loadHistory: (force) => ipcRenderer.invoke('history:load', force),
  loadMoreHistory: () => ipcRenderer.invoke('history:more'),
  openMatch: (matchId) => ipcRenderer.invoke('match:open', matchId),
  closeMatch: () => ipcRenderer.send('match:close'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  showMainWindow: (tab) => ipcRenderer.send('main:show', tab),
  windowAction: (action) => ipcRenderer.send('window:action', action),
  onMaximized: (cb) => {
    const listener = (_e: unknown, maximized: boolean): void => cb(maximized)
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.removeListener('window:maximized', listener)
  },
  onNavigate: (cb) => {
    const listener = (_e: unknown, tab: MainTab): void => cb(tab)
    ipcRenderer.on('nav', listener)
    return () => ipcRenderer.removeListener('nav', listener)
  }
}

contextBridge.exposeInMainWorld('overfox', api)
