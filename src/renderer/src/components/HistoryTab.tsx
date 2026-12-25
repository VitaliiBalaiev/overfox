import { useEffect } from 'react'
import type { AppState, PlayerStats, ViewedMatch, WinLoss } from '../../../shared/types'
import { api, formatDuration, timeAgo, winrate, wrClass } from '../lib'
import { Icon } from './Icon'
import { MatchLine } from './MatchLine'
import { MatchTable } from './MatchTable'
import { PlayerAvatar } from './PlayerAvatar'
import { RankIcon } from './RankIcon'
import { Score } from './Score'

const dayOf = (unixSeconds: number): string => new Date(unixSeconds * 1000).toDateString()

function dayName(day: string): string {
  const date = new Date(day)
  const today = new Date()
  if (day === today.toDateString()) return 'Today'
  today.setDate(today.getDate() - 1)
  if (day === today.toDateString()) return 'Yesterday'
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

const clock = (unixSeconds: number): string =>
  new Date(unixSeconds * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

function Winrate({ wl, label }: { wl: WinLoss; label: string }) {
  const wr = winrate(wl)
  return (
    <div className="profile-wr" title={`${wl.win} won, ${wl.lose} lost`}>
      <b className={wrClass(wr)}>{wr == null ? '—' : `${wr}%`}</b>
      <span className="muted small">{label}</span>
    </div>
  )
}

function Profile({ me }: { me: PlayerStats }) {
  const wins = me.recent.filter((m) => m.win).length
  return (
    <>
      <PlayerAvatar accountId={me.accountId} name={me.name} avatar={me.avatar} />
      <div className="profile-name">
        <b className="ellipsis">{me.name}</b>
        {me.recent.length > 0 && (
          <Score win={wins} lose={me.recent.length - wins} title={`Won and lost in the last ${me.recent.length} games`} />
        )}
      </div>
      <RankIcon rankTier={me.rankTier} leaderboard={me.leaderboardRank} />
      <Winrate wl={me.wl.d7} label="7 days" />
      <Winrate wl={me.wl.d30} label="30 days" />
    </>
  )
}

/** Matches under the day they were played on, with the score of that day. */
function Days({ me, heroes }: { me: PlayerStats; heroes: AppState['heroes'] }) {
  // The list is short, so its oldest day may be cut; `month` knows the whole day.
  const all = new Map([...me.month, ...me.recent].map((m) => [m.matchId, m]))
  const days = [...new Set(me.recent.map((m) => dayOf(m.startTime)))]
  return days.map((day) => {
    const played = [...all.values()].filter((m) => dayOf(m.startTime) === day)
    const wins = played.filter((m) => m.win).length
    return (
      <section className="day" key={day}>
        <h3>
          {dayName(day)}
          <span title={`${wins} won, ${played.length - wins} lost`}>
            <b className="score-win">{wins}</b> – <b className="score-loss">{played.length - wins}</b>
          </span>
        </h3>
        {me.recent
          .filter((m) => dayOf(m.startTime) === day)
          .map((m) => (
            <MatchLine
              key={m.matchId}
              match={m}
              hero={heroes[m.heroId]}
              title="Show the players of this match"
              when={clock(m.startTime)}
              onClick={() => void api.openMatch(m.matchId)}
            />
          ))}
      </section>
    )
  })
}

/** My profile and last matches; clicking one shows the same player table as in a live game. */
export function HistoryTab({ state }: { state: AppState }) {
  useEffect(() => void api.loadHistory(), [])
  if (state.viewedMatch) return <ViewedMatchCard state={state} match={state.viewedMatch} />

  const { me, status, error } = state.history
  const loading = status === 'loading'
  return (
    <div className="card">
      <div className="profile">
        {me && <Profile me={me} />}
        <button
          className={`icon-btn ${loading ? 'busy' : ''}`}
          title={loading ? 'Loading…' : 'Refresh. New matches can take a few minutes to appear'}
          aria-label="Refresh"
          disabled={loading}
          onClick={() => void api.loadHistory(true)}
        >
          <Icon name="refresh" />
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {me && me.recent.length > 0 ? (
        <Days me={me} heroes={state.heroes} />
      ) : (
        !error && (
          <p className="muted">
            {status !== 'ready'
              ? 'Loading your matches…'
              : 'No matches found. Turn on "Expose Public Match Data" in the Dota settings (Social), otherwise OpenDota cannot see your games.'}
          </p>
        )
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
