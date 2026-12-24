import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppState, MainTab, Settings } from '../../shared/types'
import { FoxLogo } from './components/FoxLogo'
import { HistoryTab } from './components/HistoryTab'
import { MatchTable, sourceLabel } from './components/MatchTable'
import { api, useAppState } from './lib'
import './styles.css'

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? 'ok' : warn ? 'warn' : 'bad'}>
      <span className="dot" />
      {children}
    </li>
  )
}

function UpdateBadge({ state }: { state: AppState }) {
  const u = state.update
  switch (u.state) {
    case 'checking':
      return <span className="muted">checking for updates…</span>
    case 'available':
      return <span>update {u.version} found, downloading…</span>
    case 'downloading':
      return <span>downloading update {u.percent}%</span>
    case 'ready':
      return (
        <button className="btn primary" onClick={() => api.installUpdate()}>
          Restart to update to {u.version}
        </button>
      )
    case 'none':
      return <span className="muted">up to date</span>
    case 'error':
      return (
        <span className="muted" title={u.message}>
          updates: {u.message.slice(0, 60)}
        </span>
      )
    default:
      return null
  }
}

// ---------------------------------------------------------------- Match tab

function StatusCard({ state }: { state: AppState }) {
  const gsiAlive = !!state.gsiLastEventAt && Date.now() - state.gsiLastEventAt < 90_000
  return (
    <div className="card">
      <h2>Status</h2>
      <ul className="checks">
        <Check ok={!!state.dotaPath}>{state.dotaPath ? 'Dota 2 found' : 'Dota 2 not found'}</Check>
        <Check ok={state.gsiInstalled}>
          Game State Integration {state.gsiInstalled ? 'installed' : 'not installed'}{' '}
          <button className="link muted" onClick={() => void api.installGsi()}>
            (reinstall)
          </button>
        </Check>
        <Check ok={gsiAlive} warn>
          {gsiAlive ? 'Dota is sending data' : 'No data from Dota (start the game; restart it after the first install)'}
        </Check>
        <Check ok={state.consoleLogFound} warn>
          {state.consoleLogFound ? 'console.log found' : 'No console.log — add -condebug to the Dota launch options'}
        </Check>
        <Check ok={!!state.settings.steamApiKey && !state.steamKeyRejected} warn={!state.settings.steamApiKey}>
          {!state.settings.steamApiKey
            ? 'No Steam Web API key — only you will be shown'
            : state.steamKeyRejected
              ? 'Steam does not accept the Web API key'
              : 'Steam Web API key set'}
        </Check>
      </ul>
      <p className="muted small">
        Phase: <b>{state.phase}</b>
        {state.matchId && <> · match {state.matchId}</>}
        {state.myAccountId && <> · your ID {state.myAccountId}</>}
        {' · '}
        {sourceLabel(state.rosterSource)}
      </p>
    </div>
  )
}

function SetupCard({ hotkey }: { hotkey: string }) {
  return (
    <div className="card">
      <h2>One-time setup</h2>
      <ol className="steps">
        <li>
          In Dota: <b>Settings → Video → Display mode: Borderless Window</b>. The overlay is a separate window on top
          of the game, so it cannot be seen in exclusive fullscreen.
        </li>
        <li>
          Steam → Dota 2 → Properties → Launch options: add <code>-condebug</code>. Overfox reads the game server from
          Dota's <code>console.log</code>.
        </li>
        <li>
          Add a free <b>Steam Web API key</b> in Settings — Steam's API lists all 10 players and their heroes.
        </li>
        <li>
          Restart Dota. In a match press <b>{hotkey}</b> to show or hide the panel.
        </li>
      </ol>
      <p className="muted small">
        Overfox does not inject anything into the game and does not read its memory. It only uses Valve's official
        Game State Integration, Dota's text logs and public APIs (Steam, OpenDota).
      </p>
    </div>
  )
}

function MatchTab({ state }: { state: AppState }) {
  return (
    <>
      <div className="grid">
        <StatusCard state={state} />
        <SetupCard hotkey={state.settings.hotkey} />
      </div>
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

function SettingsTab({ settings, error, keyRejected }: { settings: Settings; error: string | null; keyRejected: boolean }) {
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

      <div className="card">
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

function LogTab({ logs }: { logs: string[] }) {
  return (
    <div className="card">
      <h2>Event log</h2>
      <p className="hint">
        Also saved to <code>%APPDATA%\Overfox\overfox.log</code> — attach it when reporting a problem.
      </p>
      <pre className="logs">{logs.slice().reverse().join('\n') || 'No events yet.'}</pre>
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
    <div className="app">
      <header className="app-head">
        <div className="brand">
          <FoxLogo size={34} />
          <div>
            <h1>Overfox</h1>
            <span className="muted small">v{state.version} · Dota 2 stats overlay</span>
          </div>
        </div>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="head-right">
          <UpdateBadge state={state} />
          <button className="btn ghost" onClick={() => void api.checkForUpdates()}>
            Check for updates
          </button>
          <button className="btn" onClick={() => api.togglePanel()}>
            {state.panelOpen ? 'Hide' : 'Show'} panel ({state.settings.hotkey})
          </button>
        </div>
      </header>

      {tab === 'match' && <MatchTab state={state} />}
      {tab === 'history' && <HistoryTab state={state} />}
      {tab === 'settings' && <SettingsTab settings={state.settings} error={state.settingsError} keyRejected={state.steamKeyRejected} />}
      {tab === 'log' && <LogTab logs={state.logs} />}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
