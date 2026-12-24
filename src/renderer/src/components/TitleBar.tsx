import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../../shared/types'
import { api } from '../lib'
import { FoxLogo } from './FoxLogo'
import { UpdateButton } from './Updates'

interface Props {
  version: string
  update: UpdateStatus
  onCheckUpdate: () => void
}

/** Replaces the Windows title bar. Dragging, double click and edge resizing still work as usual. */
export function TitleBar({ version, update, onCheckUpdate }: Props) {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => api.onMaximized(setMaximized), [])
  return (
    <div className="titlebar">
      <FoxLogo size={20} />
      <b>Overfox</b>
      <span className="muted small">v{version}</span>
      <UpdateButton update={update} onCheck={onCheckUpdate} />
      <div className="win-buttons">
        <button title="Minimize" aria-label="Minimize" onClick={() => api.windowAction('minimize')}>
          <svg viewBox="0 0 12 12">
            <path d="M2 6h8" />
          </svg>
        </button>
        <button
          title={maximized ? 'Restore' : 'Maximize'}
          aria-label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => api.windowAction('maximize')}
        >
          <svg viewBox="0 0 12 12">
            {maximized ? <path d="M4 4V2.500a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5H8M2.500 4h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5v-5a.5.5 0 0 1 .5-.5z" /> : <rect x="2" y="2" width="8" height="8" rx="1.2" />}
          </svg>
        </button>
        <button className="win-close" title="Close to tray" aria-label="Close to tray" onClick={() => api.windowAction('close')}>
          <svg viewBox="0 0 12 12">
            <path d="M2.500 2.500l7 7M9.500 2.500l-7 7" />
          </svg>
        </button>
      </div>
    </div>
  )
}
