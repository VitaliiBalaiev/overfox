import type { TeammateLink } from '../../../shared/party'
import type { AppState, PlayerStats } from '../../../shared/types'
import { api } from '../lib'
import { MatchLine } from './MatchLine'
import { PlayerLinks, type PlayerFace } from './PlayerLinks'

interface Props {
  data: PlayerStats | null
  loading: boolean
  heroes: AppState['heroes']
  /** players of the current lobby this one was on a team with in the last 30 days */
  teammates: TeammateLink[]
  me: PlayerFace
  faceOf: (accountId: number) => PlayerFace
  /** index of this player's party line in the table */
  lane: number
  inOverlay: boolean
}

export function PlayerDetails({ data, loading, heroes, teammates, me, faceOf, lane, inOverlay }: Props) {
  if (loading) return <div className="details muted">Loading stats…</div>
  const inLobby = new Set(teammates.map((t) => t.accountId))
  const month = new Map((data?.month ?? []).map((m) => [m.matchId, m]))
  const hidden = !data || data.isPrivate

  return (
    <div className="details">
      <div className="details-party">
        <h4>Played together (30 days)</h4>
        {teammates.length === 0 ? (
          <p className="muted small">
            {hidden ? 'Unknown: match history is not available.' : 'No shared games found with anyone in this match.'}
          </p>
        ) : (
          <PlayerLinks me={me} links={teammates} faceOf={faceOf} lane={lane} inOverlay={inOverlay} />
        )}
      </div>

      <div className="details-matches">
        <h4>Recent matches</h4>
        {hidden || data.recent.length === 0 ? (
          <p className="muted small">{hidden ? 'Match history is not available.' : 'No matches in the last 6 months.'}</p>
        ) : (
          data.recent.slice(0, 10).map((m) => {
            const extra = month.get(m.matchId)
            const withNames = (extra?.mates ?? []).filter((id) => inLobby.has(id)).map((id) => faceOf(id).name)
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
