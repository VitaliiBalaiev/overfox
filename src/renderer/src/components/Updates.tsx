import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../../shared/types'
import { api } from '../lib'
import { Icon } from './Icon'

/** A small icon in the title bar that turns into a button once an update is ready to install. */
export function UpdateButton({ update, onCheck }: { update: UpdateStatus; onCheck: () => void }) {
  if (update.state === 'ready') {
    return (
      <button className="update-ready" title={`Restart and update to ${update.version}`} onClick={() => api.installUpdate()}>
        <Icon name="download" /> Update
      </button>
    )
  }
  const busy = update.state === 'checking' || update.state === 'available' || update.state === 'downloading'
  const title =
    update.state === 'checking'
      ? 'Checking for updates…'
      : update.state === 'available'
        ? `Downloading ${update.version}…`
        : update.state === 'downloading'
          ? `Downloading the update: ${update.percent}%`
          : 'Check for updates'
  return (
    <button className={`update-check ${busy ? 'busy' : ''}`} title={title} aria-label={title} disabled={busy} onClick={onCheck}>
      <Icon name="refresh" />
    </button>
  )
}

/**
 * Tells about a downloaded update (Overfox checks on start and every 3 hours).
 * `asked`: the user pressed the icon, so also answer when there is nothing new.
 */
export function UpdateToast({ update, asked, onAnswered }: { update: UpdateStatus; asked: boolean; onAnswered: () => void }) {
  const [later, setLater] = useState<string | null>(null)
  const answer = asked && (update.state === 'none' || update.state === 'error')
  useEffect(() => {
    if (!answer) return
    const t = setTimeout(onAnswered, 4000)
    return () => clearTimeout(t)
  }, [answer])

  if (update.state === 'ready' && later !== update.version) {
    return (
      <div className="toast" role="status">
        <b>New version {update.version}</b>
        <span className="muted small">Downloaded and ready to install</span>
        <div className="toast-actions">
          <button className="btn primary" onClick={() => api.installUpdate()}>
            Restart now
          </button>
          <button className="btn ghost" onClick={() => setLater(update.version)}>
            Later
          </button>
        </div>
      </div>
    )
  }
  if (!answer) return null
  return (
    <div className="toast" role="status">
      <b>{update.state === 'error' ? 'Could not check for updates' : 'You have the latest version'}</b>
      {update.state === 'error' && <span className="muted small">{update.message}</span>}
    </div>
  )
}
