import { useEffect, useLayoutEffect, useState } from 'react'
import type { AppState, History, PlayerStats, ViewedMatch, WinLoss } from '../../../shared/types'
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
  const year = date.getFullYear() === today.getFullYear() ? undefined : 'numeric'
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year })
}

const clock = (unixSeconds: number): string =>
  new Date(unixSeconds * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

function Winrate({ wl, label }: { wl: WinLoss; label: string }) {
  const games = wl.win + wl.lose
  return (
    <div className="profile-wr" title={`${wl.win} won, ${wl.lose} lost`}>
      <b className={wrClass(winrate(wl))}>{games === 0 ? '—' : `${((wl.win / games) * 100).toFixed(2)}%`}</b>
      <span className="muted small">{label}</span>
    </div>
  )
}

/** The bar counts every match loaded into the list below. */
function Profile({ me, history: { games, allTime } }: { me: PlayerStats; history: History }) {
  const wins = games.filter((m) => m.win).length
  return (
    <>
      <div className="profile-me">
        <PlayerAvatar accountId={me.accountId} name={me.name} avatar={me.avatar} />
        <div className="profile-name">
          <b className="ellipsis">{me.name}</b>
          {games.length > 0 && (
            <Score win={wins} lose={games.length - wins} title={`Won and lost in the last ${games.length} games`} />
          )}
        </div>
      </div>
      <div className="profile-stats">
        <RankIcon rankTier={me.rankTier} leaderboard={me.leaderboardRank} />
        <Winrate wl={me.wl.d7} label="7 days" />
        <Winrate wl={me.wl.d30} label="30 days" />
        <Winrate wl={me.wl.d180} label="6 months" />
        {allTime && <Winrate wl={allTime} label="All time" />}
      </div>
    </>
  )
}

/** Matches under the day they were played on, with the score of that day. */
function Days({ state, month }: { state: AppState; month: PlayerStats['month'] }) {
  const { heroes, doubleDowns } = state
  const { games, hasMore } = state.history
  const days = [...new Set(games.map((m) => dayOf(m.startTime)))]
  return days.map((day, i) => {
    const played = games.filter((m) => dayOf(m.startTime) === day)
    // More games of the oldest day may be not loaded yet: a score would be wrong there.
    const cut = hasMore && i === days.length - 1 && month.filter((m) => dayOf(m.startTime) === day).length !== played.length
    const wins = played.filter((m) => m.win).length
    return (
      <section className="day" key={day}>
        <h3>
          {dayName(day)}
          {!cut && (
            <span title={`${wins} won, ${played.length - wins} lost`}>
              <b className="score-win">{wins}</b> – <b className="score-loss">{played.length - wins}</b>
            </span>
          )}
        </h3>
        {played.map((m) => (
          <MatchLine
            key={m.matchId}
            match={m}
            hero={heroes[m.heroId]}
            title="Show the players of this match"
            when={clock(m.startTime)}
            doubleDown={doubleDowns[m.matchId]?.includes(m.slot)}
            onClick={() => {
              listScroll = scroller()?.scrollTop ?? 0
              void api.openMatch(m.matchId)
            }}
          />
        ))}
      </section>
    )
  })
}

function LoadMore() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = async () => {
    setBusy(true)
    setError(await api.loadMoreHistory())
    setBusy(false)
  }
  return (
    <>
      <div className="load-more">
        <button className={busy ? 'busy' : ''} disabled={busy} onClick={() => void load()}>
          <Icon name={busy ? 'refresh' : 'down'} /> {busy ? 'Loading…' : '20 more'}
        </button>
      </div>
      {error && <p className="error load-error">Could not load more matches: {error}</p>}
    </>
  )
}

const scroller = (): Element | null => document.querySelector('.app')
/** where the list was when a match was opened */
let listScroll = 0

/** My profile and last matches; clicking one shows the same player table as in a live game. */
export function HistoryTab({ state }: { state: AppState }) {
  useEffect(() => {
    void api.loadHistory()
    // New matches and their double downs appear by themselves while the tab is on the screen.
    const t = setInterval(() => document.visibilityState === 'visible' && void api.loadHistory(), 5 * 60_000)
    return () => clearInterval(t)
  }, [])
  const viewing = !!state.viewedMatch
  useLayoutEffect(() => {
    scroller()?.scrollTo(0, viewing ? 0 : listScroll)
    listScroll = viewing ? listScroll : 0
  }, [viewing])
  if (state.viewedMatch) return <ViewedMatchCard state={state} match={state.viewedMatch} />

  const { me, games, hasMore, status, error } = state.history
  const loading = status === 'loading'
  return (
    <div className="card history">
      <div className="profile">
        {me && <Profile me={me} history={state.history} />}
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
      {me && games.length > 0 ? (
        <Days state={state} month={me.month} />
      ) : (
        !error && (
          <p className="muted">
            {status !== 'ready'
              ? 'Loading your matches…'
              : hasMore
                ? 'No matches in the last 6 months.'
                : 'No matches found. Turn on "Expose Public Match Data" in the Dota settings (Social), otherwise OpenDota cannot see your games.'}
          </p>
        )
      )}
      {hasMore && <LoadMore />}
    </div>
  )
}

function ViewedMatchCard({ state, match }: { state: AppState; match: ViewedMatch }) {
  const { info } = match
  const doubled = state.doubleDowns[match.matchId]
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
        <MatchTable state={{ ...state, roster: info.roster.map((p) => ({ ...p, doubleDown: doubled?.includes(p.slot ?? -1) })), rosterSource: 'manual' }} />
      )}
    </div>
  )
}
