import type { PlayerStats, RosterPlayer } from './types'

export interface TeammateLink {
  accountId: number
  /** games on the same team in the last 30 days */
  games: number
  /** games in which both were (as far as OpenDota knows) queued in a party of the same size */
  partyGames: number
  /** results of those shared games */
  win: number
  lastPlayed: number
  sameTeamNow: boolean
  /** on the same team now and regularly in a party lately; a guess, Valve does not publish live parties */
  likelyParty: boolean
}

/**
 * Who of the current lobby `me` has recently played with. Uses the histories of both players,
 * so one of the two may have an incomplete list.
 */
export function findTeammates(
  me: RosterPlayer,
  roster: RosterPlayer[],
  statsOf: (accountId: number) => PlayerStats | undefined
): TeammateLink[] {
  const mine = statsOf(me.accountId)?.month ?? []
  const links: TeammateLink[] = []

  for (const other of roster) {
    if (other.accountId === me.accountId) continue
    const shared = new Map<number, { win: boolean; startTime: number; sizes: (number | null)[] }>()
    const add = (list: PlayerStats['month'], partner: number): void => {
      for (const m of list) {
        if (!m.mates.includes(partner)) continue
        const known = shared.get(m.matchId)
        if (known) known.sizes.push(m.partySize)
        else shared.set(m.matchId, { win: m.win, startTime: m.startTime, sizes: [m.partySize] })
      }
    }
    add(mine, other.accountId)
    add(statsOf(other.accountId)?.month ?? [], me.accountId)
    if (shared.size === 0) continue

    const games = [...shared.values()]
    const partyGames = games.filter((g) => {
      const sizes = g.sizes.filter((x): x is number => x != null)
      return sizes.length > 0 && sizes[0] > 1 && sizes.every((x) => x === sizes[0])
    }).length
    const sameTeamNow = me.team != null && me.team === other.team
    links.push({
      accountId: other.accountId,
      games: games.length,
      partyGames,
      win: games.filter((g) => g.win).length,
      lastPlayed: Math.max(...games.map((g) => g.startTime)),
      sameTeamNow,
      // Strangers do meet repeatedly at high ranks, so one shared game is not enough.
      likelyParty: sameTeamNow && partyGames >= 2 && partyGames * 2 >= games.length
    })
  }
  return links.sort((a, b) => Number(b.likelyParty) - Number(a.likelyParty) || b.games - a.games)
}
