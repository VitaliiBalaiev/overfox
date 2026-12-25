import type { HeroInfo, RecentMatch } from '../../../shared/types'
import { formatDuration, timeAgo } from '../lib'
import { DoubleDown } from './DoubleDown'
import { HeroImg } from './MatchTable'
import { RoleIcon } from './RoleIcon'

interface Props {
  match: RecentMatch
  hero?: HeroInfo
  title: string
  onClick: () => void
  /** instead of "2 h ago" */
  when?: string
  doubleDown?: boolean
  /** who they played with */
  children?: React.ReactNode
}

/** One finished match of a player as a clickable line. */
export function MatchLine({ match: m, hero, title, onClick, when, doubleDown, children }: Props) {
  return (
    <button className={`match-line ${m.win ? 'win' : 'loss'}`} title={title} onClick={onClick}>
      <HeroImg hero={hero} />
      <span className="ellipsis">{hero?.name ?? 'Unknown hero'}</span>
      <span className={`result ${doubleDown ? 'doubled' : ''}`}>
        <span>{m.win ? 'Win' : 'Loss'}</span>
        {doubleDown && <DoubleDown />}
      </span>
      <span>
        {m.kills} / {m.deaths} / {m.assists}
      </span>
      <span>{formatDuration(m.duration)}</span>
      <RoleIcon role={m.role} />
      <span className="ellipsis small party-line">{children}</span>
      <span className="muted small">{when ?? timeAgo(m.startTime)}</span>
    </button>
  )
}
