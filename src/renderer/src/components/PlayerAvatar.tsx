import { api } from '../lib'

/** Opens the OpenDota profile. Players without a picture get the first letter of their name. */
export function PlayerAvatar({ accountId, name, avatar }: { accountId: number; name: string; avatar: string | null }) {
  // Anonymous players of a finished match have negative ids and no profile.
  if (accountId < 0) return <div className="avatar" />
  return (
    <button
      className="avatar avatar-link"
      title={`${name}: open the profile on OpenDota`}
      onClick={(e) => {
        e.stopPropagation()
        api.openExternal(`https://www.opendota.com/players/${accountId}`)
      }}
    >
      {avatar ? <img src={avatar} alt="" draggable={false} /> : name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase()}
    </button>
  )
}
