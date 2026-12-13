import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MatchTable, sourceLabel } from './components/MatchTable'
import { FoxLogo } from './components/FoxLogo'
import { api, useAppState } from './lib'
import './styles.css'

/** Mouse over the panel → overlay catches clicks; everywhere else clicks go to Dota. */
const interactive = {
  onMouseEnter: () => api.setInteractive(true),
  onMouseLeave: () => api.setInteractive(false)
}

/** Panel drawn over the game. Opened and closed only with the hotkey (or the tray menu). */
function Overlay() {
  const state = useAppState()
  if (!state || !state.panelOpen) return null

  const close = () => {
    api.setInteractive(false)
    api.togglePanel(false)
  }

  return (
    <div className="overlay-root">
      <div className="panel" {...interactive}>
        <header className="panel-head">
          <div className="brand">
            <FoxLogo size={22} />
            <b>Overfox</b>
            <span className="muted small">
              {state.matchId ? `match ${state.matchId} · ` : ''}
              {sourceLabel(state.rosterSource)}
            </span>
          </div>
          <div className="panel-actions">
            <span className="muted small hotkey-hint">{state.settings.hotkey} to close</span>
            <button className="btn ghost" onClick={() => void api.refreshStats()}>
              Refresh
            </button>
            <button className="btn ghost" onClick={() => api.showMainWindow('settings')}>
              Settings
            </button>
            <button className="btn ghost" onClick={close} title="Close">
              ✕
            </button>
          </div>
        </header>
        <div className="panel-body">
          <MatchTable state={state} />
        </div>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Overlay />
  </StrictMode>
)
