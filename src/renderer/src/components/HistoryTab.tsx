import { useEffect } from 'react'
import type { AppState, ViewedMatch } from '../../../shared/types'
import { api, formatDuration, timeAgo } from '../lib'
import { MatchLine } from './MatchLine'
import { MatchTable } from './MatchTable'

/** My last matches; clicking one shows the same player table as in a live game. */
export function HistoryTab({ state }: { state: AppState }) {
  useEffect(() => void api.loadHistory(), [])
  if (state.viewedMatch) return <ViewedMatchCard state={state} match={state.viewedMatch} />

  const { history } = state
  return (
    <div className="card">
      <div className="card-head">
        <h2>My recent matches</h2>
        <button className="btn ghost" disabled={history.status === 'loading'} onClick={() => void api.loadHistory(true)}>
          {history.status === 'loading' ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {history.error && <p className="error">{history.error}</p>}
      {history.games.length === 0 ? (
        !history.error && (
          <p className="muted">
            {history.status !== 'ready'
              ? 'Loading your matches…'
              : 'No matches found. Turn on "Expose Public Match Data" in the Dota settings (Social), otherwise OpenDota cannot see your games.'}
          </p>
        )
      ) : (
        <>
          <p className="hint">Click a match to see everyone's stats. New matches can take a few minutes to appear.</p>
          {history.games.map((m) => (
            <MatchLine
              key={m.matchId}
              match={m}
              hero={state.heroes[m.heroId]}
              title="Show the players of this match"
              onClick={() => void api.openMatch(m.matchId)}
            />
          ))}
        </>
      )}
    </div>
  )
}

function ViewedMatchCard({ state, match }: { state: AppState; match: ViewedMatch }) {
  const { info } = match
  return (
    <div className="card">
      <div className="card-head">
        <button className="btn ghost" onClick={() => api.closeMatch()}>
          ← All matches
        </button>
        <button className="btn ghost" onClick={() => api.openExternal(`https://www.opendota.com/matches/${match.matchId}`)}>
          Open on OpenDota
        </button>
      </div>
      {info && (
        <p className="match-summary">
          {info.radiantWin != null && (
            <b className={info.radiantWin ? 'radiant' : 'dire'}>{info.radiantWin ? 'Radiant' : 'Dire'} won</b>
          )}
          <span>
            {info.radiantScore} : {info.direScore}
          </span>
          <span>{formatDuration(info.duration)}</span>
          <span className="muted">{timeAgo(info.startTime)}</span>
          <span className="muted small">Winrates and recent games are as of now, not as of that match.</span>
        </p>
      )}
      {match.error ? (
        <p className="error">
          Could not load the match: {match.error}{' '}
          <button className="link accent" onClick={() => void api.openMatch(match.matchId)}>
            Try again
          </button>
        </p>
      ) : !info ? (
        <p className="muted">Loading the match…</p>
      ) : (
        <MatchTable state={{ ...state, roster: info.roster, rosterSource: 'manual' }} />
      )}
    </div>
  )
}
