import type { TeammateLink } from '../../../shared/party'
import type { AppState, PlayerStats } from '../../../shared/types'
import { api, timeAgo } from '../lib'
import { MatchLine } from './MatchLine'

interface Props {
  /** negative for anonymous players of a finished match */
  accountId: number
  data: PlayerStats | null
  loading: boolean
  heroes: AppState['heroes']
  /** players of the current lobby this one was on a team with in the last 30 days */
  teammates: TeammateLink[]
  nameOf: (accountId: number) => string
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export function PlayerDetails({ accountId, data, loading, heroes, teammates, nameOf }: Props) {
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
                {!t.sameTeamNow && <span className="muted small"> on the other team in this match</span>}
                <div className="muted small">
                  {plural(t.games, 'game')} together, {t.win} won · {t.partyGames} in a party · last {timeAgo(t.lastPlayed)}
                </div>
              </li>
            ))}
          </ul>
        )}
        {accountId > 0 && (
          <button className="link accent small profile-link" onClick={() => api.openExternal(`https://www.opendota.com/players/${accountId}`)}>
            Profile on OpenDota
          </button>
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
              <MatchLine
                key={m.matchId}
                match={m}
                hero={heroes[m.heroId]}
                title="Open the match on OpenDota"
                onClick={() => api.openExternal(`https://www.opendota.com/matches/${m.matchId}`)}
              >
                {withNames.length > 0 ? (
                  `with ${withNames.join(', ')}`
                ) : extra?.partySize && extra.partySize > 1 ? (
                  <span className="muted">party of {extra.partySize}</span>
                ) : null}
              </MatchLine>
            )
          })
        )}
      </div>
    </div>
  )
}
