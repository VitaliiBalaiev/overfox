import { useState } from 'react'
import { rankName } from '../lib'

const ICONS = 'https://www.opendota.com/assets/images/dota2/rank_icons/'

/** Dota's rank medal with stars; the leaderboard place is shown under Immortal. */
export function RankIcon({ rankTier, leaderboard }: { rankTier: number | null; leaderboard: number | null }) {
  const [failed, setFailed] = useState(false)
  const name = rankName(rankTier, leaderboard)
  if (!rankTier) {
    return (
      <span className="muted" title={name}>
        —
      </span>
    )
  }
  if (failed) return <span className="muted tiny">{name}</span>

  const medal = Math.floor(rankTier / 10)
  const stars = rankTier % 10
  // Top 10 and top 100 have their own Immortal medals.
  const icon = medal === 8 && leaderboard ? (leaderboard <= 10 ? '8c' : leaderboard <= 100 ? '8b' : '8') : String(medal)
  return (
    <span className="rank" title={name}>
      <img src={`${ICONS}rank_icon_${icon}.png`} alt={name} draggable={false} onError={() => setFailed(true)} />
      {medal < 8 && stars > 0 && <img src={`${ICONS}rank_star_${stars}.png`} alt="" draggable={false} />}
      {medal === 8 && leaderboard && <b>{leaderboard}</b>}
    </span>
  )
}
