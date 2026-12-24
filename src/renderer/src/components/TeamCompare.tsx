import type { AppState, RosterPlayer } from '../../../shared/types'
import { winrate } from '../lib'
import { RankIcon } from './RankIcon'

interface TeamSummary {
  players: number
  /** average medal in Dota's rank_tier format, null when nobody's rank is known */
  rankTier: number | null
  ranked: number
  /** average of the players' 30-day winrates, so one very active player does not outweigh the rest */
  winrate: number | null
  withWinrate: number
  /** games the players have on the heroes they play now, last 6 months */
  heroGames: number
}

const MIN_GAMES = 5
const IMMORTAL = 36
const average = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length

function averageRank(tiers: number[]): number | null {
  if (tiers.length === 0) return null
  // Herald 1 = 1, Herald 5 = 5, Guardian 1 = 6 … Immortal = 36
  const step = Math.round(average(tiers.map((t) => (t >= 80 ? IMMORTAL : (Math.floor(t / 10) - 1) * 5 + (t % 10)))))
  return step >= IMMORTAL ? 80 : (Math.floor((step - 1) / 5) + 1) * 10 + ((step - 1) % 5) + 1
}

function summarize(players: RosterPlayer[], state: AppState): TeamSummary {
  const tiers: number[] = []
  const rates: number[] = []
  let heroGames = 0
  for (const p of players) {
    const e = state.stats[p.accountId]
    if (e?.status !== 'ready') continue
    if (e.data.rankTier) tiers.push(e.data.rankTier)
    if (e.data.isPrivate) continue
    const { win, lose } = e.data.wl.d30
    if (win + lose >= MIN_GAMES) rates.push(winrate({ win, lose })!)
    if (p.heroId) heroGames += e.data.heroStats[p.heroId]?.games ?? 0
  }
  return {
    players: players.length,
    rankTier: averageRank(tiers),
    ranked: tiers.length,
    winrate: rates.length > 0 ? Math.round(average(rates)) : null,
    withWinrate: rates.length,
    heroGames
  }
}

function Side({ name, team, className }: { name: string; team: TeamSummary; className: string }) {
  return (
    <div className={`side side-${className}`}>
      <span title={`Average rank of ${team.ranked} of ${team.players} players`}>
        <RankIcon rankTier={team.rankTier} leaderboard={null} />
      </span>
      <div>
        <b className={className}>{name}</b>
        <div className="muted small">{team.heroGames} games on their heroes</div>
      </div>
      <div className="side-wr" title={`Average 30-day winrate of the players with at least ${MIN_GAMES} games`}>
        <b className={className}>{team.winrate == null ? '—' : `${team.winrate}%`}</b>
        <span className="muted tiny">
          avg winrate, 30 days · {team.withWinrate} of {team.players} players
        </span>
      </div>
    </div>
  )
}

/** Which team looks stronger: average rank, form and experience on the current heroes. */
export function TeamCompare({ radiant, dire, state }: { radiant: RosterPlayer[]; dire: RosterPlayer[]; state: AppState }) {
  const a = summarize(radiant, state)
  const b = summarize(dire, state)
  if (a.winrate == null && b.winrate == null) return null
  return (
    <div className="compare">
      <Side name="Radiant" team={a} className="radiant" />
      <Side name="Dire" team={b} className="dire" />
      {a.winrate != null && b.winrate != null && (
        <div className="compare-bar">
          <i style={{ flexGrow: a.winrate, background: 'var(--radiant)' }} />
          <i style={{ flexGrow: b.winrate, background: 'var(--dire)' }} />
        </div>
      )}
    </div>
  )
}
