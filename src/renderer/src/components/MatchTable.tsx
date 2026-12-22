import { useMemo, useState } from 'react'
import { findTeammates, type TeammateLink } from '../../../shared/party'
import type { AppState, HeroInfo, RosterPlayer, RosterSource, StatsEntry, SteamInfo, WinLoss } from '../../../shared/types'
import { PlayerDetails } from './PlayerDetails'
import { api, rankName, timeAgo, winrate, wrClass } from '../lib'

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
  nameOf: (accountId: number) => string
}

function PlayerRow({ player, entry, heroes, steam, teammates, nameOf }: PlayerRowProps) {
  const [open, setOpen] = useState(false)
  const party = teammates.filter((t) => t.likelyParty)
  const current = player.heroId ? heroes[player.heroId] : undefined
  const data = entry?.status === 'ready' ? entry.data : null
  const heroStat = data && player.heroId ? data.heroStats[player.heroId] : undefined
  const heroWr = heroStat ? winrate(heroStat) : null
  const anonymous = player.accountId < 0 // finished match, OpenDota does not know who it was
  const profileUrl = `https://www.opendota.com/players/${player.accountId}`

  return (
    <div className={`player ${player.isMe ? 'row-me' : ''} ${open ? 'open' : ''}`}>
      <div
        className="row row-click"
        onClick={(e) => {
          // Links and match tiles inside the row keep their own action.
          if (!(e.target as HTMLElement).closest('button')) setOpen(!open)
        }}
      >
        <button className="chevron" aria-expanded={open} aria-label="Recent matches and party" onClick={() => setOpen(!open)}>
          ›
        </button>
        <div className="cell-hero">
          <HeroImg hero={current} size="md" />
          {player.kda && (
            <span className="kda small" title="Kills / deaths / assists in this match">
              {player.kda.kills}/{player.kda.deaths}/{player.kda.assists}
            </span>
          )}
        </div>

        <div className="cell-player">
          {data?.avatar ? <img className="avatar" src={data.avatar} alt="" draggable={false} /> : <div className="avatar" />}
          <div className="player-meta">
            <button className="link name" disabled={anonymous} onClick={() => api.openExternal(profileUrl)} title="Open profile on OpenDota">
              <span className="ellipsis">{anonymous ? 'Anonymous' : (data?.name ?? player.name ?? `#${player.accountId}`)}</span>
              {player.isMe && <span className="tag">you</span>}
            </button>
            {party.length > 0 && (
              <span className="party-line tiny" title="Same team in this match and often in a party over the last 30 days">
                Party: {party.map((t) => nameOf(t.accountId)).join(', ')}
              </span>
            )}
            <span className="muted small">
              {data ? rankName(data.rankTier, data.leaderboardRank) : entry?.status === 'error' ? 'error' : anonymous ? '' : '…'}
            </span>
            <SteamFacts steam={steam} />
          </div>
        </div>

        {anonymous ? (
          <div className="cell-wide muted">🔒 Hidden player: OpenDota does not know who this is.</div>
        ) : entry?.status === 'loading' || !entry ? (
          <div className="cell-wide muted">Loading stats…</div>
        ) : entry.status === 'error' ? (
          <div className="cell-wide error">Could not load stats: {entry.error}</div>
        ) : data!.isPrivate ? (
          <div className="cell-wide muted private">
            🔒 Match history is private ("Expose Public Match Data" is off) — no winrates or heroes anywhere.
            {steam?.dotaHours != null && (
              <>
                {' '}
                Steam: <b>{steam.dotaHours.toLocaleString('en-US')} h</b> in Dota
                {steam.dotaHours2w ? <>, {steam.dotaHours2w} h in the last 2 weeks</> : null}.
              </>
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
                  </>
                ) : (
                  <span className="muted small">first game in 6 mo.</span>
                )
              ) : (
                <span className="muted small">—</span>
              )}
            </div>

            <div className="cell-top">
              {data!.topHeroes.slice(0, 5).map((h) => {
                const wr = winrate(h)
                return (
                  <div className="top-hero" key={h.heroId}>
                    <HeroImg hero={heroes[h.heroId]} title={`${heroes[h.heroId]?.name ?? h.heroId}: ${h.games} games, ${wr}% WR`} />
                    <span className={`small ${wrClass(wr)}`}>{wr}%</span>
                    <span className="muted tiny">{h.games}</span>
                  </div>
                )
              })}
            </div>

            <div className="cell-recent">
              {data!.recent.slice(0, 10).map((m) => (
                <button
                  key={m.matchId}
                  className={`recent ${m.win ? 'win' : 'loss'}`}
                  title={`${heroes[m.heroId]?.name ?? ''} — ${m.win ? 'Win' : 'Loss'}, ${m.kills}/${m.deaths}/${m.assists}, ${timeAgo(m.startTime)}`}
                  onClick={() => api.openExternal(`https://www.opendota.com/matches/${m.matchId}`)}
                >
                  <HeroImg hero={heroes[m.heroId]} title="" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {open && <PlayerDetails data={data} loading={!anonymous && (!entry || entry.status === 'loading')} heroes={heroes} teammates={teammates} nameOf={nameOf} />}
    </div>
  )
}

function TeamBlock({ title, className, players, state }: { title: string; className: string; players: RosterPlayer[]; state: AppState }) {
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
  const nameOf = (id: number): string => {
    const e = state.stats[id]
    return (e?.status === 'ready' ? e.data.name : state.roster.find((p) => p.accountId === id)?.name) ?? `#${id}`
  }
  if (players.length === 0) return null
  return (
    <section className="team">
      <h3 className={className}>{title}</h3>
      <div className="row row-head">
        <div />
        <div className="cell-hero">Hero</div>
        <div className="cell-player">Player</div>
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
          nameOf={nameOf}
        />
      ))}
    </section>
  )
}

export function MatchTable({ state }: { state: AppState }) {
  const { roster } = state
  if (roster.length === 0) {
    return (
      <div className="empty">
        No players yet. As soon as you load into a match, all 10 players show up here.
        <br />
        <span className="muted small">
          Needs the <code>-condebug</code> launch option and a Steam Web API key. You can also enter players manually
          under Settings.
        </span>
      </div>
    )
  }
  const radiant = roster.filter((p) => p.team === 0)
  const dire = roster.filter((p) => p.team === 1)
  const unknown = roster.filter((p) => p.team == null)
  const onlyMe = roster.length === 1 && roster[0].isMe && state.rosterSource !== 'manual'
  return (
    <div className="match">
      {onlyMe && (
        <div className="notice">
          {state.settings.steamApiKey ? (
            state.serverFound ? (
              <>Waiting for Steam to share the match lobby (usually during the draft or at the start of the game)…</>
            ) : (
              <>
                Game server not found yet. Make sure Dota runs with the <code>-condebug</code> launch option.
              </>
            )
          ) : (
            <>
              Dota does not write the other players to its logs, so the lobby comes from the official Steam API.{' '}
              <b>Add a Steam Web API key</b> in Settings (free,{' '}
              <button className="link accent" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
                steamcommunity.com/dev/apikey
              </button>
              ) and all 10 players will show up here.
            </>
          )}
        </div>
      )}
      <TeamBlock title="Radiant" className="radiant" players={radiant} state={state} />
      <TeamBlock title="Dire" className="dire" players={dire} state={state} />
      <TeamBlock title="Players" className="neutral" players={unknown} state={state} />
    </div>
  )
}
