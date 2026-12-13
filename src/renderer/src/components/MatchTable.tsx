import type { AppState, HeroInfo, RosterPlayer, StatsEntry, WinLoss } from '../../../shared/types'
import { api, rankName, timeAgo, winrate, wrClass } from '../lib'

function HeroImg({ hero, size = 'sm', title }: { hero?: HeroInfo; size?: 'sm' | 'md'; title?: string }) {
  if (!hero) return <div className={`hero hero-${size} hero-empty`} title={title ?? 'Ще не пікнув'} />
  return <img className={`hero hero-${size}`} src={hero.img} alt={hero.name} title={title ?? hero.name} draggable={false} />
}

function Wr({ wl, label }: { wl: WinLoss; label: string }) {
  const games = wl.win + wl.lose
  const wr = winrate(wl)
  return (
    <div className="wr-cell" title={`${label}: ${wl.win} перемог / ${wl.lose} поразок`}>
      <span className={`wr ${wrClass(wr)}`}>{wr == null ? '—' : `${wr}%`}</span>
      <span className="muted small">{games} ігор</span>
    </div>
  )
}

function PlayerRow({ player, entry, heroes }: { player: RosterPlayer; entry?: StatsEntry; heroes: AppState['heroes'] }) {
  const current = player.heroId ? heroes[player.heroId] : undefined
  const data = entry?.status === 'ready' ? entry.data : null
  const heroStat = data && player.heroId ? data.heroStats[player.heroId] : undefined
  const heroWr = heroStat ? winrate(heroStat) : null
  const profileUrl = `https://www.opendota.com/players/${player.accountId}`

  return (
    <div className={`row ${player.isMe ? 'row-me' : ''}`}>
      <div className="cell-hero">
        <HeroImg hero={current} size="md" />
      </div>

      <div className="cell-player">
        {data?.avatar ? <img className="avatar" src={data.avatar} alt="" draggable={false} /> : <div className="avatar" />}
        <div className="player-meta">
          <button className="link name" onClick={() => api.openExternal(profileUrl)} title="Відкрити профіль на OpenDota">
            {data?.name ?? player.name ?? `#${player.accountId}`}
            {player.isMe && <span className="tag">ти</span>}
          </button>
          <span className="muted small">
            {data ? rankName(data.rankTier, data.leaderboardRank) : entry?.status === 'error' ? 'помилка' : '…'}
          </span>
        </div>
      </div>

      {entry?.status === 'loading' || !entry ? (
        <div className="cell-wide muted">Завантажую статистику…</div>
      ) : entry.status === 'error' ? (
        <div className="cell-wide error">Не вдалося завантажити: {entry.error}</div>
      ) : data!.isPrivate ? (
        <div className="cell-wide muted">🔒 Профіль приватний (не відкрито «Expose Public Match Data»)</div>
      ) : (
        <>
          <Wr wl={data!.wl.d7} label="7 днів" />
          <Wr wl={data!.wl.d30} label="30 днів" />
          <Wr wl={data!.wl.d180} label="6 місяців" />

          <div className="cell-on-hero">
            {current ? (
              heroStat ? (
                <>
                  <span className={`wr ${wrClass(heroWr)}`}>{heroWr}%</span>
                  <span className="muted small">{heroStat.games} ігор</span>
                </>
              ) : (
                <span className="muted small">перша гра за 6 міс.</span>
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
                  <HeroImg hero={heroes[h.heroId]} title={`${heroes[h.heroId]?.name ?? h.heroId}: ${h.games} ігор, ${wr}% WR`} />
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
                title={`${heroes[m.heroId]?.name ?? ''} — ${m.win ? 'Перемога' : 'Поразка'}, ${m.kills}/${m.deaths}/${m.assists}, ${timeAgo(m.startTime)}`}
                onClick={() => api.openExternal(`https://www.opendota.com/matches/${m.matchId}`)}
              >
                <HeroImg hero={heroes[m.heroId]} title="" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function TeamBlock({ title, className, players, state }: { title: string; className: string; players: RosterPlayer[]; state: AppState }) {
  if (players.length === 0) return null
  return (
    <section className="team">
      <h3 className={className}>{title}</h3>
      <div className="row row-head">
        <div className="cell-hero">Герой</div>
        <div className="cell-player">Гравець</div>
        <div className="wr-cell">7 днів</div>
        <div className="wr-cell">30 днів</div>
        <div className="wr-cell">6 міс.</div>
        <div className="cell-on-hero">На цьому герої</div>
        <div className="cell-top">Улюблені герої (6 міс.)</div>
        <div className="cell-recent">Останні ігри</div>
      </div>
      {players.map((p) => (
        <PlayerRow key={p.accountId} player={p} entry={state.stats[p.accountId]} heroes={state.heroes} />
      ))}
    </section>
  )
}

export function MatchTable({ state }: { state: AppState }) {
  const { roster } = state
  if (roster.length === 0) {
    return (
      <div className="empty">
        Гравців ще не знайдено. Як тільки ти зайдеш у катку, тут з'являться всі 10 гравців.
        <br />
        <span className="muted small">
          Потрібен параметр запуску <code>-condebug</code> або Steam API ключ. Також можна ввести гравців вручну в
          головному вікні.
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
              <>Чекаю, поки Steam віддасть склад гри (зазвичай з'являється під час піку або на старті гри)…</>
            ) : (
              <>Сервер гри ще не знайдено. Переконайся, що Dota запущена з <code>-condebug</code>.</>
            )
          ) : (
            <>
              Dota не пише інших гравців у свої логи, тому склад лобі береться з офіційного Steam API.{' '}
              <b>Додай Steam Web API ключ</b> у налаштуваннях (безкоштовно,{' '}
              <button className="link accent" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
                steamcommunity.com/dev/apikey
              </button>
              ), і тут з'являться всі 10 гравців.
            </>
          )}
        </div>
      )}
      <TeamBlock title="Radiant" className="radiant" players={radiant} state={state} />
      <TeamBlock title="Dire" className="dire" players={dire} state={state} />
      <TeamBlock title="Гравці" className="neutral" players={unknown} state={state} />
    </div>
  )
}
