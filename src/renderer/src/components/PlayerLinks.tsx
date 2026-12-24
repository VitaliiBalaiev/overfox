import type { TeammateLink } from '../../../shared/party'
import { timeAgo } from '../lib'
import { PlayerAvatar } from './PlayerAvatar'

export interface PlayerFace {
  accountId: number
  name: string
  avatar: string | null
}

interface Props {
  me: PlayerFace
  links: TeammateLink[]
  faceOf: (accountId: number) => PlayerFace
  /** which party line of the table this player belongs to, for the same color */
  lane: number
  inOverlay: boolean
}

const ROW = 46
const FROM_X = 34
const TO_X = 92

/** 1 game = a thin line, 30 and more = the thickest one. */
const thickness = (games: number): number => 1.5 + (Math.min(games, 30) / 30) * 5.5

/** Games won and lost together, without words. */
function Score({ win, lose }: { win: number; lose: number }) {
  return (
    <span className="score">
      {win > 0 && <b className="score-win">{win}</b>}
      <span className="score-bar">
        {win > 0 && <i style={{ flexGrow: win, background: 'var(--great)' }} />}
        {lose > 0 && <i style={{ flexGrow: lose, background: 'var(--bad)' }} />}
      </span>
      {lose > 0 && <b className="score-loss">{lose}</b>}
    </span>
  )
}

/** Who of this match the player was on a team with lately: the thicker the line, the more games together. */
export function PlayerLinks({ me, links, faceOf, lane, inOverlay }: Props) {
  const height = links.length * ROW
  const middle = height / 2
  const mid = (FROM_X + TO_X) / 2
  return (
    <div className={`links lane-${lane}`} style={{ height }}>
      <svg width={TO_X} height={height} aria-hidden="true">
        {links.map((t, i) => {
          const y = i * ROW + ROW / 2
          return (
            <path
              key={t.accountId}
              className={t.likelyParty ? 'link-party' : 'link-met'}
              d={`M${FROM_X - 4} ${middle}C${mid} ${middle} ${mid} ${y} ${TO_X} ${y}`}
              strokeWidth={t.likelyParty ? thickness(t.games) : 1.5}
            />
          )
        })}
      </svg>
      <div className="links-me">
        <PlayerAvatar {...me} plain={inOverlay} />
      </div>
      {links.map((t, i) => {
        const face = faceOf(t.accountId)
        return (
          <div
            key={t.accountId}
            className={`links-row ${t.likelyParty ? 'in-party' : ''}`}
            style={{ top: i * ROW, height: ROW, left: TO_X }}
            title={`${face.name}${t.likelyParty ? ' (likely party)' : ''}: ${t.win} won, ${t.games - t.win} lost together, ${t.partyGames} in a party, last ${timeAgo(t.lastPlayed)}`}
          >
            <PlayerAvatar {...face} plain={inOverlay} />
            <div className="links-text">
              <span className="name">
                <b className="ellipsis">{face.name}</b>
                {!t.sameTeamNow && (
                  <span className="tag tag-enemy" title="On the other team in this match">
                    enemy
                  </span>
                )}
              </span>
              <Score win={t.win} lose={t.games - t.win} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
