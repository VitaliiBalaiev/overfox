import { api } from '../lib'

interface Props {
  accountId: number
  name: string
  avatar: string | null
  /** only a picture: a browser must not open over the game */
  plain?: boolean
}

/** Opens the OpenDota profile. Players without a picture get the first letter of their name. */
export function PlayerAvatar({ accountId, name, avatar, plain }: Props) {
  // Anonymous players of a finished match have negative ids and no profile.
  if (accountId < 0) return <div className="avatar" />
  const face = avatar ? <img src={avatar} alt="" draggable={false} /> : name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase()
  if (plain) return <div className="avatar avatar-face">{face}</div>
  return (
    <button
      className="avatar avatar-face avatar-link"
      title={`${name}: open the profile on OpenDota`}
      onClick={(e) => {
        e.stopPropagation()
        api.openExternal(`https://www.opendota.com/players/${accountId}`)
      }}
    >
      {face}
    </button>
  )
}
