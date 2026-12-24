import { StrictMode, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { MatchTable, sourceLabel } from './components/MatchTable'
import { FoxLogo } from './components/FoxLogo'
import { api, useAppState } from './lib'
import './styles.css'

/** Tells the main process where the panel is: clicks there go to the panel, everywhere else to Dota. */
function usePanelRect(open: boolean, scale: number) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const report = (): void => {
      const { x, y, width, height } = el.getBoundingClientRect()
      api.setPanelRect({ x, y, width, height })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    window.addEventListener('resize', report)
    let lastSeen = 0
    const seen = (): void => {
      if (Date.now() - lastSeen < 200) return
      lastSeen = Date.now()
      api.mouseSeen()
    }
    window.addEventListener('mousemove', seen)
    return () => {
      window.removeEventListener('mousemove', seen)
      observer.disconnect()
      window.removeEventListener('resize', report)
      api.setPanelRect(null)
    }
  }, [open, scale]) // a transform does not trigger the ResizeObserver
  return ref
}

/** Panel drawn over the game. Opened and closed only with the hotkey (or the tray menu). */
function Overlay() {
  const state = useAppState()
  const scale = (state?.settings.panelScale ?? 100) / 100
  const panelRef = usePanelRect(!!state?.panelOpen, scale)
  if (!state || !state.panelOpen) return null

  const close = () => api.togglePanel(false)

  return (
    <div className="overlay-root">
      <div
        className="panel"
        ref={panelRef}
        style={{ '--scale': scale, opacity: state.settings.panelOpacity / 100 } as React.CSSProperties}
      >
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
