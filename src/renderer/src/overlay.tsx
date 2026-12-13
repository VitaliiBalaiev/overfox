import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MatchTable } from './components/MatchTable'
import { FoxLogo } from './components/FoxLogo'
import { api, useAppState } from './lib'
import './styles.css'

/** Mouse over icon/panel → overlay catches clicks; everywhere else clicks go to Dota. */
const interactive = {
  onMouseEnter: () => api.setInteractive(true),
  onMouseLeave: () => api.setInteractive(false)
}

function Overlay() {
  const state = useAppState()
  if (!state) return null
  const readyCount = state.roster.filter((p) => state.stats[p.accountId]?.status === 'ready').length

  const close = () => {
    api.togglePanel(false)
    api.setInteractive(false)
  }

  return (
    <div className="overlay-root">
      {state.iconVisible && (
        <button
          className={`fox-button ${state.panelOpen ? 'active' : ''} ${readyCount > 0 && !state.panelOpen ? 'pulse' : ''}`}
          onClick={() => api.togglePanel()}
          title={`Overfox (${state.settings.hotkey})`}
          {...interactive}
        >
          <FoxLogo size={30} />
          {readyCount > 0 && <span className="badge">{readyCount}</span>}
        </button>
      )}

      {state.panelOpen && (
        <div className="panel" {...interactive}>
          <header className="panel-head">
            <div className="brand">
              <FoxLogo size={22} />
              <b>Overfox</b>
              <span className="muted small">
                {state.matchId ? `match ${state.matchId}` : ''} · {sourceLabel(state.rosterSource)}
              </span>
            </div>
            <div className="panel-actions">
              <button className="btn ghost" onClick={() => void api.refreshStats()}>
                Оновити
              </button>
              <button className="btn ghost" onClick={() => api.showMainWindow()}>
                Налаштування
              </button>
              <button className="btn ghost" onClick={close} title={`Закрити (${state.settings.hotkey})`}>
                ✕
              </button>
            </div>
          </header>
          <div className="panel-body">
            <MatchTable state={state} />
          </div>
        </div>
      )}
    </div>
  )
}

export function sourceLabel(src: string): string {
  switch (src) {
    case 'console-log':
      return 'склад з логу гри'
    case 'steam-realtime':
      return 'склад зі Steam API'
    case 'manual':
      return 'ручний список'
    default:
      return 'склад лобі не знайдено, показую тебе'
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Overlay />
  </StrictMode>
)
