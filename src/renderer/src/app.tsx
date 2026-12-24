import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppState, MainTab, Settings } from '../../shared/types'
import { HistoryTab } from './components/HistoryTab'
import { MatchTable, sourceLabel } from './components/MatchTable'
import { SetupCard } from './components/SetupCard'
import { StatusCard } from './components/StatusCard'
import { TitleBar } from './components/TitleBar'
import { UpdateToast } from './components/Updates'
import { api, useAppState } from './lib'
import './styles.css'

// ---------------------------------------------------------------- Match tab

function MatchTab({ state, openSettings }: { state: AppState; openSettings: (block: string) => void }) {
  return (
    <>
      <StatusCard state={state} openSettings={openSettings} />
      <div className="card">
        <div className="card-head">
          <h2>Current match</h2>
          <button className="btn ghost" onClick={() => void api.refreshStats()}>
            Refresh stats
          </button>
        </div>
        <MatchTable state={state} />
      </div>
    </>
  )
}

// ---------------------------------------------------------------- Settings tab

function SettingsTab({ state }: { state: AppState }) {
  const { settings, settingsError: error, steamKeyRejected: keyRejected } = state
  // The panel look is saved on its own as soon as a slider moves, see PanelLook.
  const { panelScale, panelOpacity, ...form } = settings
  const formKey = JSON.stringify(form)
  const [draft, setDraft] = useState(form)
  const [saved, setSaved] = useState(false)
  useEffect(() => setDraft(JSON.parse(formKey)), [formKey])
  const dirty = JSON.stringify(draft) !== formKey
  const field = <K extends keyof typeof form>(k: K, v: Settings[K]) => {
    setSaved(false)
    setDraft({ ...draft, [k]: v })
  }
  const save = async () => {
    await api.saveSettings(draft)
    setSaved(true)
  }

  return (
    <div className="settings">
      {error && <div className="notice error-notice">{error}. Settings work until Overfox restarts.</div>}
      <SetupCard state={state} />
      <div className="card">
        <h2>General</h2>
        <label>
          Panel hotkey
          <input value={draft.hotkey} onChange={(e) => field('hotkey', e.target.value)} placeholder="Alt+Shift+D" />
          <span className="hint">Shows / hides the stats panel over the game. Format: Alt+Shift+D, Ctrl+F1, F10…</span>
        </label>
        <label className="row-check">
          <input type="checkbox" checked={draft.launchOnStartup} onChange={(e) => field('launchOnStartup', e.target.checked)} />
          Start with Windows (in the tray)
        </label>
      </div>

      <PanelLook scale={panelScale} opacity={panelOpacity} />

      <div className="card" id="keys">
        <h2>API keys</h2>
        <label>
          <span>
            Steam Web API key <span className="muted">(recommended)</span>
          </span>
          <input
            type="password"
            value={draft.steamApiKey}
            onChange={(e) => field('steamApiKey', e.target.value.trim())}
            placeholder="32 characters"
          />
          {keyRejected && <span className="error small">Steam does not accept this key. Copy it again from the page below.</span>}
          <span className="hint">
            Free at{' '}
            <button className="link accent" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
              steamcommunity.com/dev/apikey
            </button>{' '}
            (any domain name, e.g. <code>localhost</code>). Used to get all players and heroes of your match from Valve's
            official API. Stored only on this PC.
          </span>
        </label>
        <label>
          <span>
            OpenDota API key <span className="muted">(optional)</span>
          </span>
          <input type="password" value={draft.openDotaApiKey} onChange={(e) => field('openDotaApiKey', e.target.value.trim())} />
          <span className="hint">Without a key: 60 requests/min (about 2 per player) — plenty for a few friends.</span>
        </label>
      </div>

      <div className="settings-actions">
        {saved && !dirty && <span className="muted">Saved</span>}
        <button className="btn primary" disabled={!dirty} onClick={() => void save()}>
          Save settings
        </button>
      </div>

      <ManualPlayers settings={settings} />
    </div>
  )
}

/** Applied right away, so the effect is visible on the open panel. */
function PanelLook({ scale, opacity }: { scale: number; opacity: number }) {
  const [value, setValue] = useState({ panelScale: scale, panelOpacity: opacity })
  useEffect(() => {
    if (value.panelScale === scale && value.panelOpacity === opacity) return
    const t = setTimeout(() => void api.saveSettings(value), 120)
    return () => clearTimeout(t)
    // Only the user's own changes are saved.
  }, [value])

  const slider = (key: keyof typeof value, label: string, min: number, max: number) => (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={5} value={value[key]} onChange={(e) => setValue({ ...value, [key]: Number(e.target.value) })} />
      <span className="muted">{value[key]}%</span>
    </label>
  )
  return (
    <div className="card">
      <h2>Panel over the game</h2>
      {slider('panelScale', 'Size', 60, 130)}
      {slider('panelOpacity', 'Opacity', 40, 100)}
      <p className="hint">Changes apply immediately. Open the panel to see them.</p>
      <div className="actions">
        <button className="btn ghost" onClick={() => setValue({ panelScale: 100, panelOpacity: 100 })}>
          Reset
        </button>
        <button className="btn ghost" onClick={() => api.togglePanel()}>
          Show / hide panel
        </button>
      </div>
    </div>
  )
}

function ManualPlayers({ settings }: { settings: Settings }) {
  const [text, setText] = useState(settings.manualPlayers)
  return (
    <div className="card">
      <h2>Look up players manually</h2>
      <p className="hint">
        Paste up to 10 account IDs or profile links (OpenDota, Dotabuff, STRATZ, Steam), separated by spaces or new
        lines. With exactly 10, the first 5 go to Radiant. Results appear on the Match tab and in the panel.
      </p>
      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="https://www.dotabuff.com/players/111620041"
      />
      <div className="actions">
        <button
          className="btn primary"
          onClick={async () => {
            await api.saveSettings({ manualPlayers: text })
            await api.loadManualPlayers()
          }}
        >
          Show stats
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Log tab

function LogTab({ state }: { state: AppState }) {
  return (
    <div className="card">
      <h2>Event log</h2>
      <p className="hint">
        Also saved to <code>%APPDATA%\Overfox\overfox.log</code> — attach it when reporting a problem.
      </p>
      <p className="muted small">
        Phase: <b>{state.phase}</b>
        {state.matchId && <> · match {state.matchId}</>}
        {state.myAccountId && <> · your ID {state.myAccountId}</>}
        {' · '}
        {sourceLabel(state.rosterSource)}
      </p>
      <pre className="logs">{state.logs.slice().reverse().join('\n') || 'No events yet.'}</pre>
    </div>
  )
}

// ---------------------------------------------------------------- shell

const TABS: { id: MainTab; label: string }[] = [
  { id: 'match', label: 'Match' },
  { id: 'history', label: 'Recent games' },
  { id: 'settings', label: 'Settings' },
  { id: 'log', label: 'Log' }
]

function App() {
  const state = useAppState()
  const [tab, setTab] = useState<MainTab>('match')
  const [, tick] = useState(0)
  /** block of the Settings tab to scroll to */
  const [block, setBlock] = useState<string | null>(null)
  const [askedUpdate, setAskedUpdate] = useState(false)
  useEffect(() => {
    if (tab !== 'settings' || !block) return
    document.getElementById(block)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setBlock(null)
  }, [tab, block])
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000)
    const off = api.onNavigate(setTab)
    return () => {
      clearInterval(t)
      off()
    }
  }, [])
  if (!state) return null

  return (
    <>
      <TitleBar
        version={state.version}
        update={state.update}
        onCheckUpdate={() => {
          setAskedUpdate(true)
          void api.checkForUpdates()
        }}
      />
      <div className="app">
        <header className="app-head">
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                <span data-label={t.label}>{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="head-right">
            <button className="btn" onClick={() => api.togglePanel()}>
              {state.panelOpen ? 'Hide' : 'Show'} panel ({state.settings.hotkey})
            </button>
          </div>
        </header>

        {tab === 'match' && (
          <MatchTab
            state={state}
            openSettings={(id) => {
              setTab('settings')
              setBlock(id)
            }}
          />
        )}
        {tab === 'history' && <HistoryTab state={state} />}
        {tab === 'settings' && <SettingsTab state={state} />}
        {tab === 'log' && <LogTab state={state} />}
      </div>
      <UpdateToast update={state.update} asked={askedUpdate} onAnswered={() => setAskedUpdate(false)} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
