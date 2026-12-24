import type { Role } from '../../../shared/types'

const LABELS: Record<Role, string> = {
  carry: 'Carry',
  mid: 'Mid',
  offlane: 'Offlane',
  'soft-support': 'Soft support',
  'hard-support': 'Hard support',
  core: 'Core',
  support: 'Support'
}

const SHAPES: Record<Role, React.ReactNode> = {
  // sword
  carry: <path d="M13 3 6 10M4 8l4 4M5.500 10.500 3 13" />,
  // diagonal lane between two bases
  mid: <path d="M4.500 11.500l7-7M2.500 10v3.500H6M10 2.500h3.500V6" />,
  // shield
  offlane: <path d="M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z" />,
  // spark
  'soft-support': <path d="M8 2l1.500 4.500L14 8 9.500 9.500 8 14 6.500 9.500 2 8l4.500-1.500z" />,
  // cross
  'hard-support': <path d="M6 2.500h4V6h3.500v4H10v3.500H6V10H2.500V6H6z" />,
  core: <path d="M13 3 6 10M4 8l4 4M5.500 10.500 3 13" />,
  support: <path d="M6 2.500h4V6h3.500v4H10v3.500H6V10H2.500V6H6z" />
}

export function RoleIcon({ role, share }: { role: Role | null; share?: number }) {
  if (!role) return <span className="role muted">—</span>
  const estimated = role === 'core' || role === 'support'
  const title =
    share !== undefined
      ? 'Most common role in the last 50 matches, estimated from lane and last hits'
      : estimated
        ? 'Lane unknown: OpenDota has not parsed this match'
        : 'Estimated from lane and last hits'
  return (
    <span className={`role role-${role}`} title={title}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {SHAPES[role]}
      </svg>
      {LABELS[role]}
      {share !== undefined && ` ${Math.round(share * 100)}%`}
    </span>
  )
}
