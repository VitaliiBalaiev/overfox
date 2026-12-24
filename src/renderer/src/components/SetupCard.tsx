import { useState } from 'react'
import type { AppState } from '../../../shared/types'
import { api } from '../lib'
import { Icon } from './Icon'

interface Step {
  title: string
  text: React.ReactNode
  done: boolean
  action?: React.ReactNode
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="btn ghost with-icon"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** What has to be done once. Overfox checks every step itself. */
export function SetupCard({ state }: { state: AppState }) {
  const steps: Step[] = [
    {
      title: 'Borderless Window',
      text: 'Dota → Settings → Video → Display mode. In fullscreen the panel is not visible',
      done: state.exclusiveFullscreen === false
    },
    {
      title: 'Launch option',
      text: (
        <>
          Steam → Dota 2 → Properties → Launch options: add <code>-condebug</code>
        </>
      ),
      done: state.consoleLogFound,
      action: <CopyButton text="-condebug" />
    },
    {
      title: 'Steam Web API key',
      text: 'Shows all 10 players. Free, enter it below in API keys',
      done: !!state.settings.steamApiKey && !state.steamKeyRejected,
      action: (
        <button className="btn ghost" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
          Get a key
        </button>
      )
    },
    {
      title: 'Restart Dota',
      text: `Then press ${state.settings.hotkey} in a match to open the panel`,
      done: !!state.gsiLastEventAt,
      action: (
        <button className="btn ghost" title="If Dota is running but this step stays open" onClick={() => void api.installGsi()}>
          Reinstall connection
        </button>
      )
    }
  ]
  return (
    <div className="card" id="setup">
      <h2>
        Setup <span className="muted small">{steps.filter((s) => s.done).length} of {steps.length} done</span>
      </h2>
      {steps.map((s, i) => (
        <div className="setup-step" key={s.title}>
          <span className={`step-mark ${s.done ? 'done' : ''}`}>{s.done ? <Icon name="check" /> : i + 1}</span>
          <div className="status-text">
            <b>{s.title}</b>
            <span className="muted small">{s.text}</span>
          </div>
          {!s.done && s.action}
        </div>
      ))}
      <p className="hint">
        Overfox does not change the game or read its memory. It uses only Valve's Game State Integration, Dota's text log
        and public data from Steam and OpenDota.
      </p>
    </div>
  )
}
