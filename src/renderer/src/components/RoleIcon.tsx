import type { Role } from '../../../shared/types'
// Inlined, because a page opened from file:// may not load masks from other files.
import carry from '../assets/roles/carry.png?inline'
import hardSupport from '../assets/roles/hard-support.png?inline'
import mid from '../assets/roles/mid.png?inline'
import offlane from '../assets/roles/offlane.png?inline'
import softSupport from '../assets/roles/soft-support.png?inline'

const LABELS: Record<Role, string> = {
  carry: 'Carry',
  mid: 'Mid',
  offlane: 'Offlane',
  'soft-support': 'Soft support',
  'hard-support': 'Hard support',
  core: 'Core',
  support: 'Support'
}

// Dota's own role icons. Without the lane we only know core / support, shown with the closest icon.
const ICONS: Record<Role, string> = {
  carry,
  mid,
  offlane,
  'soft-support': softSupport,
  'hard-support': hardSupport,
  core: carry,
  support: hardSupport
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
      <i className="role-icon" style={{ maskImage: `url(${ICONS[role]})` }} />
      {LABELS[role]}
      {share !== undefined && ` ${Math.round(share * 100)}%`}
    </span>
  )
}
