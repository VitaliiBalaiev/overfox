import { useEffect, useState } from 'react'
import type { AppState, OverfoxApi, WinLoss } from '../../shared/types'
import { createMockApi } from './mock'

declare global {
  interface Window {
    overfox?: OverfoxApi
  }
}

/** Real API inside Electron; mock data when the page is opened in a normal browser (UI development). */
export const api: OverfoxApi = window.overfox ?? createMockApi()

export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null)
  useEffect(() => {
    void api.getState().then(setState)
    return api.onState(setState)
  }, [])
  return state
}

const MEDALS = ['', 'Herald', 'Guardian', 'Crusader', 'Archon', 'Legend', 'Ancient', 'Divine', 'Immortal']

export function rankName(rankTier: number | null, leaderboard: number | null): string {
  if (!rankTier) return 'Unranked'
  const medal = Math.floor(rankTier / 10)
  const stars = rankTier % 10
  if (medal === 8) return leaderboard ? `Immortal #${leaderboard}` : 'Immortal'
  return `${MEDALS[medal] ?? '?'} ${stars || ''}`.trim()
}

export function winrate(w: WinLoss | { win: number; games: number }): number | null {
  const games = 'games' in w ? w.games : w.win + w.lose
  if (!games) return null
  return Math.round((w.win / games) * 100)
}

export function wrClass(wr: number | null): string {
  if (wr == null) return 'wr-none'
  if (wr >= 55) return 'wr-great'
  if (wr >= 50) return 'wr-good'
  if (wr >= 45) return 'wr-meh'
  return 'wr-bad'
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export function timeAgo(unixSeconds: number): string {
  const diff = Date.now() / 1000 - unixSeconds
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} min ago`
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`
  const days = Math.round(diff / 86400)
  return days === 1 ? '1 day ago' : `${days} days ago`
}
