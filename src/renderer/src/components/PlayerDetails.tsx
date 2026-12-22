import type { TeammateLink } from '../../../shared/party'
import type { AppState, PlayerStats } from '../../../shared/types'
import { api, formatDuration, timeAgo } from '../lib'
import { HeroImg } from './MatchTable'
import { RoleIcon } from './RoleIcon'

interface Props {
  data: PlayerStats | null
  loading: boolean
  heroes: AppState['heroes']
  /** players of the current lobby this one was on a team with in the last 30 days */
  teammates: TeammateLink[]
  nameOf: (accountId: number) => string
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export function PlayerDetails({ data, loading, heroes, teammates, nameOf }: Props) {
  if (loading) return <div className="details muted">Loading stats…</div>
  const inLobby = new Set(teammates.map((t) => t.accountId))
  const month = new Map((data?.month ?? []).map((m) => [m.matchId, m]))
  const hidden = !data || data.isPrivate

  return (
    <div className="details">
      <div className="details-party">
        <h4>Played with someone here (30 days)</h4>
        {teammates.length === 0 ? (
          <p className="muted small">
            {hidden ? 'Unknown: match history is not available.' : 'No shared games found with anyone in this match.'}
          </p>
        ) : (
          <ul>
            {teammates.map((t) => (
              <li key={t.accountId}>
                <b>{nameOf(t.accountId)}</b>
                {t.likelyParty && <span className="tag tag-party">likely party</span>}
                {!t.sameTeamNow && <span className="muted small"> not on the same team now</span>}
                <div className="muted small">
                  {plural(t.games, 'game')} together, {t.win} won · {t.partyGames} in a party · last {timeAgo(t.lastPlayed)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="details-matches">
        <h4>Recent matches</h4>
        {hidden || data.recent.length === 0 ? (
          <p className="muted small">{hidden ? 'Match history is not available.' : 'No matches in the last 6 months.'}</p>
        ) : (
          data.recent.slice(0, 10).map((m) => {
            const extra = month.get(m.matchId)
            const withNames = (extra?.mates ?? []).filter((id) => inLobby.has(id)).map(nameOf)
            return (
              <button
                key={m.matchId}
                className={`match-line ${m.win ? 'win' : 'loss'}`}
                title="Open the match on OpenDota"
                onClick={() => api.openExternal(`https://www.opendota.com/matches/${m.matchId}`)}
              >
                <HeroImg hero={heroes[m.heroId]} />
                <span className="ellipsis">{heroes[m.heroId]?.name ?? 'Unknown hero'}</span>
                <span className="result">{m.win ? 'Win' : 'Loss'}</span>
                <span>
                  {m.kills} / {m.deaths} / {m.assists}
                </span>
                <span>{formatDuration(m.duration)}</span>
                <RoleIcon role={m.role} />
                <span className="ellipsis small party-line">
                  {withNames.length > 0
                    ? `with ${withNames.join(', ')}`
                    : extra?.partySize && extra.partySize > 1
                      ? <span className="muted">party of {extra.partySize}</span>
                      : null}
                </span>
                <span className="muted small">{timeAgo(m.startTime)}</span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
