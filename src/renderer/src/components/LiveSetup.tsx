import type { AppState } from '../../../shared/types'
import { api } from '../lib'

/** Everything a live match needs. Finished matches come from OpenDota and work without any of it. */
function missingSteps(state: AppState): React.ReactNode[] {
  const missing: React.ReactNode[] = []
  const keyLink = (
    <button className="link accent" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
      steamcommunity.com/dev/apikey
    </button>
  )
  if (!state.settings.steamApiKey) {
    missing.push(
      <>
        <b>Add your Steam Web API key</b> in Settings (free, {keyLink}). Without it only you are shown.
      </>
    )
  } else if (state.steamKeyRejected) {
    missing.push(
      <>
        <b>Steam does not accept your API key.</b> Copy it again from {keyLink} and save it in Settings.
      </>
    )
  }
  if (!state.dotaPath) {
    missing.push(<b>Dota 2 was not found on this PC.</b>)
    return missing
  }
  if (!state.consoleLogFound) {
    missing.push(
      <>
        <b>
          Add <code>-condebug</code>
        </b>{' '}
        in Steam → Dota 2 → Properties → Launch options, then restart Dota.
      </>
    )
  }
  if (state.dotaRestartNeeded) {
    missing.push(
      <>
        <b>Restart Dota.</b> The connection was updated, and Dota reads it only when it starts.
      </>
    )
  } else if (!state.gsiLastEventAt) {
    missing.push(
      <>
        <b>Dota is not sending data yet.</b> Start Dota. If it was already running when you installed Overfox, restart it once.
      </>
    )
  }
  return missing
}

export function LiveSetup({ state, inOverlay }: { state: AppState; inOverlay: boolean }) {
  const missing = missingSteps(state)
  if (missing.length > 0) {
    // The Match tab has the same in StatusCard.
    if (!inOverlay) return null
    return (
      <div className="notice">
        Missing for live matches:
        <ul className="missing">
          {missing.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      </div>
    )
  }
  if (state.roster.length === 0) return null
  return (
    <div className="notice">
      {state.serverFound ? (
        <>Waiting for Steam to share the match lobby (usually during the draft or at the start of the game)…</>
      ) : (
        <>
          Game server not found yet. If this does not change during the match, check that Dota was started with{' '}
          <code>-condebug</code>.
        </>
      )}
    </div>
  )
}
