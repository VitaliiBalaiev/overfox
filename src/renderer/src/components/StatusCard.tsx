import type { AppState } from '../../../shared/types'
import { api } from '../lib'
import { Icon, type IconName } from './Icon'

interface Problem {
  icon: IconName
  title: string
  text: React.ReactNode
  /** id of the block in Settings that solves it, or an action */
  fix?: string | (() => void)
}

/** Only what the user has to do; Dota not running is not a problem. */
function problemsOf(state: AppState): Problem[] {
  if (!state.dotaPath) return [{ icon: 'game', title: 'Dota 2 not found', text: 'Install it through Steam, then restart Overfox' }]
  const list: Problem[] = []
  if (!state.gsiInstalled) {
    list.push({ icon: 'plug', title: 'Dota is not connected', text: 'Install the connection, then restart Dota', fix: () => void api.installGsi() })
  }
  if (state.dotaRestartNeeded) {
    list.push({ icon: 'plug', title: 'Restart Dota', text: 'The connection was updated, and Dota reads it only when it starts' })
  }
  if (state.exclusiveFullscreen) {
    list.push({ icon: 'screen', title: 'The panel cannot be seen in fullscreen', text: 'Switch Dota to Borderless Window', fix: 'setup' })
  }
  if (!state.consoleLogFound) {
    list.push({
      icon: 'file',
      title: 'Launch option missing',
      text: (
        <>
          Add <code>-condebug</code> to the Dota launch options
        </>
      ),
      fix: 'setup'
    })
  }
  if (!state.settings.steamApiKey) {
    list.push({ icon: 'key', title: 'No Steam key', text: 'Without it you see only yourself in live matches', fix: 'keys' })
  } else if (state.steamKeyRejected) {
    list.push({ icon: 'key', title: 'Steam does not accept your key', text: 'Copy it again and save it in Settings', fix: 'keys' })
  }
  return list
}

export function StatusCard({ state, openSettings }: { state: AppState; openSettings: (block: string) => void }) {
  const problems = problemsOf(state)
  if (problems.length === 0) {
    const live = !!state.gsiLastEventAt && Date.now() - state.gsiLastEventAt < 90_000
    return (
      <div className="card status">
        <span className="status-icon good">
          <Icon name="check" />
        </span>
        <div className="status-text">
          <b>{live ? 'Connected to Dota' : 'Ready to play'}</b>
          <span className="muted small">
            {live ? `Press ${state.settings.hotkey} in a match to open the panel` : 'Everything is set up. Start Dota and play'}
          </span>
        </div>
        <div className="status-done">
          <Icon name="game" title="Dota 2 found" />
          <Icon name="plug" title="Connection installed" />
          <Icon name="file" title="Game log found" />
          <Icon name="key" title="Steam key set" />
          <span className={live ? '' : 'off'}>
            <Icon name="pulse" title={live ? 'Dota is sending data' : 'Dota is not running'} />
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="card status-problems">
      <h2>{problems.length === 1 ? 'One thing left' : `${problems.length} things left`}</h2>
      {problems.map((p) => (
        <div className="status" key={p.title}>
          <span className="status-icon warn">
            <Icon name={p.icon} />
          </span>
          <div className="status-text">
            <b>{p.title}</b>
            <span className="muted small">{p.text}</span>
          </div>
          {p.fix && (
            <button className="btn primary" onClick={() => (typeof p.fix === 'string' ? openSettings(p.fix) : p.fix?.())}>
              Fix
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
