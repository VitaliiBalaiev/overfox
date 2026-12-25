import { useMemo, useState } from 'react'
import { findTeammates, lineSegment, partyGroups, type LineSegment, type TeammateLink } from '../../../shared/party'
import type { AppState, HeroInfo, PlayerStats, RosterPlayer, RosterSource, StatsEntry, SteamInfo, WinLoss } from '../../../shared/types'
import { DoubleDown } from './DoubleDown'
import { LiveSetup } from './LiveSetup'
import { PartyLines, PartyLinesBelow } from './PartyLines'
import { PlayerAvatar } from './PlayerAvatar'
import { PlayerDetails } from './PlayerDetails'
import type { PlayerFace } from './PlayerLinks'
import { RankIcon } from './RankIcon'
import { RoleIcon } from './RoleIcon'
import { TeamCompare } from './TeamCompare'
import { api, timeAgo, winrate, wrClass } from '../lib'

export function sourceLabel(src: RosterSource): string {
  switch (src) {
    case 'console-log':
      return 'lobby from game log'
    case 'steam-realtime':
      return 'lobby from Steam API'
    case 'manual':
      return 'manual list'
    default:
      return 'lobby not found yet, showing you'
  }
}

export function HeroImg({ hero, size = 'sm', title }: { hero?: HeroInfo; size?: 'sm' | 'md'; title?: string }) {
  if (!hero) return <div className={`hero hero-${size} hero-empty`} title={title ?? 'Not picked yet'} />
  return <img className={`hero hero-${size}`} src={hero.img} alt={hero.name} title={title ?? hero.name} draggable={false} />
}

function Wr({ wl, label }: { wl: WinLoss; label: string }) {
  const games = wl.win + wl.lose
  const wr = winrate(wl)
  return (
    <div className="wr-cell" title={`${label}: ${wl.win} wins / ${wl.lose} losses`}>
      <span className={`wr ${wrClass(wr)}`}>{wr == null ? '—' : `${wr}%`}</span>
      <span className="muted small">{games} games</span>
    </div>
  )
}

/** Low Dota hours or a fresh Steam account often means a smurf. */
function isSuspicious(steam?: SteamInfo): boolean {
  if (!steam) return false
  const yearsOld = steam.createdAt ? (Date.now() / 1000 - steam.createdAt) / (365 * 86400) : null
  return (steam.dotaHours != null && steam.dotaHours < 500) || (yearsOld != null && yearsOld < 1)
}

function Streak({ streak }: { streak: number }) {
  const n = Math.abs(streak)
  if (n < 3) return null
  return (
    <span className={`tag streak ${streak > 0 ? 'streak-win' : 'streak-loss'}`} title={`${n} ${streak > 0 ? 'wins' : 'losses'} in a row`}>
      {streak > 0 ? 'W' : 'L'}
      {n}
    </span>
  )
}

/** Shown after two weeks without a match. */
function daysOff(data: PlayerStats): number | null {
  if (data.recent.length === 0) return null
  const days = Math.floor((Date.now() / 1000 - data.recent[0].startTime) / 86400)
  return days >= 14 ? days : null
}

function SteamFacts({ steam }: { steam?: SteamInfo }) {
  if (!steam) return null
  const parts: string[] = []
  if (steam.dotaHours != null) parts.push(`${steam.dotaHours.toLocaleString('en-US')} h`)
  if (steam.createdAt) parts.push(`since ${new Date(steam.createdAt * 1000).getFullYear()}`)
  if (steam.level != null) parts.push(`lvl ${steam.level}`)
  if (parts.length === 0) return <span className="muted tiny">Steam profile private</span>
  return (
    <span className="muted tiny" title="From the public Steam profile: hours in Dota, account created, Steam level">
      {parts.join(' · ')}
      {isSuspicious(steam) && <span className="tag tag-warn">low hours</span>}
    </span>
  )
}

interface PlayerRowProps {
  player: RosterPlayer
  entry?: StatsEntry
  heroes: AppState['heroes']
  steam?: SteamInfo
  teammates: TeammateLink[]
  /** one entry per party of the team: the piece of its line in this row */
  partyLines: (LineSegment | null)[]
  faceOf: (accountId: number) => PlayerFace
  /** the panel over the game: no avatars in the rows */
  inOverlay: boolean
}

function PlayerRow({ player, entry, heroes, steam, teammates, partyLines, faceOf, inOverlay }: PlayerRowProps) {
  const [open, setOpen] = useState(false)
  const me = faceOf(player.accountId)
  const party = teammates.filter((t) => t.likelyParty)
  const current = player.heroId ? heroes[player.heroId] : undefined
  const data = entry?.status === 'ready' ? entry.data : null
  const heroStat = data && player.heroId ? data.heroStats[player.heroId] : undefined
  const heroWr = heroStat ? winrate(heroStat) : null
  const isMainHero = !!heroStat && heroStat.games >= 15 && data!.topHeroes[0]?.heroId === heroStat.heroId
  const away = data ? daysOff(data) : null
  const anonymous = player.accountId < 0 // finished match, OpenDota does not know who it was

  return (
    <div className={`player ${player.isMe ? 'row-me' : ''} ${open ? 'open' : ''}`}>
      {/* The whole row toggles, only the avatar has its own click action. The button is for the keyboard. */}
      <div className="row row-click" onClick={() => setOpen(!open)}>
        <button className="chevron" aria-expanded={open} aria-label="Recent matches and party">
          ›
        </button>
        <div
          className="cell-party"
          title={
            party.length > 0
              ? `Likely party with ${party.map((t) => `${faceOf(t.accountId).name} (${t.partyGames} party games in 30 days)`).join(', ')}`
              : undefined
          }
        />
        <PartyLines segments={partyLines} />
        <div className="cell-hero">
          <HeroImg hero={current} size="md" />
          {player.kda && (
            <span className="kda small" title="Kills / deaths / assists in this match">
              {player.kda.kills}/{player.kda.deaths}/{player.kda.assists}
            </span>
          )}
        </div>

        <div className="cell-player">
          {!inOverlay && <PlayerAvatar {...me} />}
          <div className="player-meta">
            <span className="name">
              <span className="ellipsis">{anonymous ? 'Anonymous' : (data?.name ?? player.name ?? `#${player.accountId}`)}</span>
              {player.isMe && <span className="tag">you</span>}
              {player.doubleDown && <DoubleDown />}
              {data && <Streak streak={data.streak} />}
              {away && (
                <span className="tag tag-off" title={`Last match ${away} days ago`}>
                  {away} d off
                </span>
              )}
            </span>
            {data?.mainRole && <RoleIcon role={data.mainRole.role} share={data.mainRole.share} />}
            <SteamFacts steam={steam} />
          </div>
        </div>

        <div className="cell-rank">{data && <RankIcon rankTier={data.rankTier} leaderboard={data.leaderboardRank} />}</div>

        {anonymous ? (
          <div className="cell-wide muted">🔒 Hidden player: OpenDota does not know who this is.</div>
        ) : entry?.status === 'loading' || !entry ? (
          <div className="cell-wide muted">Loading stats…</div>
        ) : entry.status === 'error' ? (
          <div className="cell-wide error">Could not load stats: {entry.error}</div>
        ) : data!.isPrivate ? (
          <div className="cell-wide muted private" title='"Expose Public Match Data" is off in their Dota settings, so nobody has their winrates or heroes'>
            <div>🔒 Match history private</div>
            {steam?.dotaHours != null && (
              <div className="small">
                <b>{steam.dotaHours.toLocaleString('en-US')} h</b> in Dota
                {steam.dotaHours2w ? ` · ${steam.dotaHours2w} h in the last 2 weeks` : ''}
              </div>
            )}
          </div>
        ) : (
          <>
            <Wr wl={data!.wl.d7} label="7 days" />
            <Wr wl={data!.wl.d30} label="30 days" />
            <Wr wl={data!.wl.d180} label="6 months" />

            <div className="cell-on-hero">
              {current ? (
                heroStat ? (
                  <>
                    <span className={`wr ${wrClass(heroWr)}`}>{heroWr}%</span>
                    <span className="muted small">{heroStat.games} games</span>
                    {isMainHero && (
                      <span className="tag-text tag-main" title="Their most played hero in the last 6 months">
                        main hero
                      </span>
                    )}
                  </>
                ) : (
                  <span className="tag-text tag-new" title="No games on this hero in the last 6 months">
                    new hero
                  </span>
                )
              ) : (
                <span className="muted small">—</span>
              )}
            </div>

            <div className="cell-top">
              {data!.topHeroes.slice(0, 5).map((h) => {
                const wr = winrate(h)
                return (
                  <div className={`top-hero ${h.heroId === player.heroId ? 'current' : ''}`} key={h.heroId}>
                    <HeroImg hero={heroes[h.heroId]} title={`${heroes[h.heroId]?.name ?? h.heroId}: ${h.games} games, ${wr}% WR`} />
                    <span className={`small ${wrClass(wr)}`}>{wr}%</span>
                    <span className="muted tiny">{h.games}</span>
                  </div>
                )
              })}
            </div>

            <div className="cell-recent">
              {data!.recent.slice(0, 12).map((m) => (
                <span
                  key={m.matchId}
                  className={`recent ${m.win ? 'win' : 'loss'}`}
                  title={`${heroes[m.heroId]?.name ?? ''} — ${m.win ? 'Win' : 'Loss'}, ${m.kills}/${m.deaths}/${m.assists}, ${timeAgo(m.startTime)}`}
                >
                  <HeroImg hero={heroes[m.heroId]} title="" />
                  <b>{m.win ? 'W' : 'L'}</b>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      {open && (
        <div className="details-wrap">
          <PartyLinesBelow segments={partyLines} />
          <PlayerDetails
            data={data}
            loading={!anonymous && (!entry || entry.status === 'loading')}
            heroes={heroes}
            teammates={teammates}
            me={me}
            faceOf={faceOf}
            inOverlay={inOverlay}
            lane={Math.max(0, partyLines.findIndex((s) => s && s !== 'pass'))}
          />
        </div>
      )}
    </div>
  )
}

interface TeamBlockProps {
  title: string
  className: string
  players: RosterPlayer[]
  state: AppState
  inOverlay: boolean
}

function TeamBlock({ title, className, players, state, inOverlay }: TeamBlockProps) {
  // Matching up everyone's last 30 days is only worth redoing when the lobby or the stats change.
  const statsKey = state.roster
    .map((p) => {
      const e = state.stats[p.accountId]
      return `${p.accountId}:${p.team}:${e?.status === 'ready' ? e.data.fetchedAt : ''}`
    })
    .join()
  const teammates = useMemo(() => {
    const statsOf = (id: number) => {
      const e = state.stats[id]
      return e?.status === 'ready' ? e.data : undefined
    }
    return new Map(state.roster.map((p) => [p.accountId, findTeammates(p, state.roster, statsOf)]))
  }, [statsKey])
  const faceOf = (accountId: number): PlayerFace => {
    const e = state.stats[accountId]
    const data = e?.status === 'ready' ? e.data : null
    const name = data?.name ?? state.roster.find((p) => p.accountId === accountId)?.name ?? `#${accountId}`
    return { accountId, name, avatar: data?.avatar ?? null }
  }
  if (players.length === 0) return null
  const ids = players.map((p) => p.accountId)
  const parties = partyGroups(ids, (id) => teammates.get(id) ?? [])
  return (
    <section className="team">
      <h3 className={className}>{title}</h3>
      <div className="row row-head">
        <div />
        <div />
        <div className="cell-hero">Hero</div>
        <div className="cell-player">Player</div>
        <div className="cell-rank">Rank</div>
        <div className="wr-cell">7 days</div>
        <div className="wr-cell">30 days</div>
        <div className="wr-cell">6 mo.</div>
        <div className="cell-on-hero">On this hero</div>
        <div className="cell-top">Most played (6 mo.)</div>
        <div className="cell-recent">Recent games</div>
      </div>
      {players.map((p) => (
        <PlayerRow
          key={p.accountId}
          player={p}
          entry={state.stats[p.accountId]}
          heroes={state.heroes}
          steam={state.steam[p.accountId]}
          teammates={teammates.get(p.accountId) ?? []}
          partyLines={parties.map((g) => lineSegment(ids, g, p.accountId))}
          faceOf={faceOf}
          inOverlay={inOverlay}
        />
      ))}
    </section>
  )
}

export function MatchTable({ state, inOverlay = false }: { state: AppState; inOverlay?: boolean }) {
  const { roster } = state
  if (roster.length === 0) {
    return (
      <div className="empty">
        No players yet. As soon as you load into a match, all 10 players show up here.
        <LiveSetup state={state} inOverlay={inOverlay} />
      </div>
    )
  }
  const radiant = roster.filter((p) => p.team === 0)
  const dire = roster.filter((p) => p.team === 1)
  const unknown = roster.filter((p) => p.team == null)
  const onlyMe = roster.length === 1 && roster[0].isMe && state.rosterSource !== 'manual'
  return (
    <div className="match">
      {onlyMe && <LiveSetup state={state} inOverlay={inOverlay} />}
      {radiant.length > 0 && dire.length > 0 && <TeamCompare radiant={radiant} dire={dire} state={state} />}
      <TeamBlock title="Radiant" className="radiant" players={radiant} state={state} inOverlay={inOverlay} />
      <TeamBlock title="Dire" className="dire" players={dire} state={state} inOverlay={inOverlay} />
      <TeamBlock title="Players" className="neutral" players={unknown} state={state} inOverlay={inOverlay} />
    </div>
  )
}
