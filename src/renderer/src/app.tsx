import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppState, Settings } from '../../shared/types'
import { FoxLogo } from './components/FoxLogo'
import { MatchTable } from './components/MatchTable'
import { api, useAppState } from './lib'
import './styles.css'

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? 'ok' : warn ? 'warn' : 'bad'}>
      <span className="dot" />
      {children}
    </li>
  )
}

function UpdateBadge({ state }: { state: AppState }) {
  const u = state.update
  switch (u.state) {
    case 'checking':
      return <span className="muted">перевіряю оновлення…</span>
    case 'available':
      return <span>знайдено {u.version}, завантажую…</span>
    case 'downloading':
      return <span>завантаження оновлення {u.percent}%</span>
    case 'ready':
      return (
        <button className="btn primary" onClick={() => api.installUpdate()}>
          Перезапустити й оновити до {u.version}
        </button>
      )
    case 'none':
      return <span className="muted">остання версія</span>
    case 'error':
      return <span className="muted" title={u.message}>оновлення: {u.message.slice(0, 60)}</span>
    default:
      return null
  }
}

function SettingsForm({ settings }: { settings: Settings }) {
  const [draft, setDraft] = useState(settings)
  useEffect(() => setDraft(settings), [settings])
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)
  const field = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v })

  return (
    <div className="card">
      <h2>Налаштування</h2>
      <label>
        Гаряча клавіша панелі
        <input value={draft.hotkey} onChange={(e) => field('hotkey', e.target.value)} placeholder="Alt+Shift+D" />
        <span className="hint">Формат Electron: Alt+Shift+D, Ctrl+F1, F10…</span>
      </label>
      <label>
        Steam Web API ключ <span className="muted">(рекомендовано)</span>
        <input
          type="password"
          value={draft.steamApiKey}
          onChange={(e) => field('steamApiKey', e.target.value.trim())}
          placeholder="32 символи"
        />
        <span className="hint">
          Безкоштовно на{' '}
          <button className="link" onClick={() => api.openExternal('https://steamcommunity.com/dev/apikey')}>
            steamcommunity.com/dev/apikey
          </button>
          . Дає склад лобі й героїв усіх гравців через офіційний API Valve. Твій профіль Steam має мати публічні
          «Подробиці ігор». Ключ зберігається тільки на твоєму ПК.
        </span>
      </label>
      <label>
        OpenDota API ключ <span className="muted">(необов'язково)</span>
        <input
          type="password"
          value={draft.openDotaApiKey}
          onChange={(e) => field('openDotaApiKey', e.target.value.trim())}
        />
        <span className="hint">Без ключа: 60 запитів/хв (≈ 2 запити на гравця). Для пари друзів цього вистачає.</span>
      </label>
      <label className="row-check">
        <input type="checkbox" checked={draft.launchOnStartup} onChange={(e) => field('launchOnStartup', e.target.checked)} />
        Запускати разом з Windows (у трей)
      </label>
      <label className="row-check">
        <input type="checkbox" checked={draft.alwaysShowIcon} onChange={(e) => field('alwaysShowIcon', e.target.checked)} />
        Завжди показувати іконку Overfox поверх екрану (не тільки в катці)
      </label>
      <div className="actions">
        <button className="btn primary" disabled={!dirty} onClick={() => void api.saveSettings(draft)}>
          Зберегти
        </button>
      </div>
    </div>
  )
}

function ManualPlayers({ settings }: { settings: Settings }) {
  const [text, setText] = useState(settings.manualPlayers)
  return (
    <div className="card">
      <h2>Гравці вручну</h2>
      <p className="hint">
        Встав до 10 ID або посилань на профілі (OpenDota, Dotabuff, STRATZ, Steam), через пробіл або з нового рядка.
        Якщо їх 10, перші 5 підуть у Radiant.
      </p>
      <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://www.dotabuff.com/players/111620041" />
      <div className="actions">
        <button
          className="btn primary"
          onClick={async () => {
            await api.saveSettings({ manualPlayers: text })
            await api.loadManualPlayers()
          }}
        >
          Показати статистику
        </button>
      </div>
    </div>
  )
}

function App() {
  const state = useAppState()
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(t)
  }, [])
  if (!state) return null

  const gsiAlive = !!state.gsiLastEventAt && Date.now() - state.gsiLastEventAt < 90_000

  return (
    <div className="app">
      <header className="app-head">
        <div className="brand">
          <FoxLogo size={34} />
          <div>
            <h1>Overfox</h1>
            <span className="muted small">v{state.version} · Dota 2 stats overlay</span>
          </div>
        </div>
        <div className="head-right">
          <UpdateBadge state={state} />
          <button className="btn ghost" onClick={() => void api.checkForUpdates()}>
            Перевірити оновлення
          </button>
          <button className="btn" onClick={() => api.togglePanel()}>
            {state.panelOpen ? 'Сховати' : 'Показати'} панель ({state.settings.hotkey})
          </button>
        </div>
      </header>

      <div className="grid">
        <div className="card">
          <h2>Статус</h2>
          <ul className="checks">
            <Check ok={!!state.dotaPath}>{state.dotaPath ? 'Dota 2 знайдена' : 'Dota 2 не знайдена'}</Check>
            <Check ok={state.gsiInstalled}>
              Game State Integration {state.gsiInstalled ? 'встановлено' : 'не встановлено'}{' '}
              <button className="link" onClick={() => void api.installGsi()}>
                (перевстановити)
              </button>
            </Check>
            <Check ok={gsiAlive} warn>
              {gsiAlive ? 'Dota передає дані' : 'Немає даних від Dota (запусти гру; після першого встановлення перезапусти її)'}
            </Check>
            <Check ok={state.consoleLogFound || !!state.settings.steamApiKey} warn>
              Джерело складу лобі:{' '}
              {[state.consoleLogFound && 'console.log', state.settings.steamApiKey && 'Steam API'].filter(Boolean).join(' + ') ||
                'немає (див. «Як налаштувати»)'}
            </Check>
          </ul>
          <p className="muted small">
            Фаза: <b>{state.phase}</b>
            {state.matchId && <> · match {state.matchId}</>}
            {state.myAccountId && <> · твій ID {state.myAccountId}</>}
          </p>
        </div>

        <div className="card">
          <h2>Як налаштувати (1 раз)</h2>
          <ol className="steps">
            <li>
              У Dota: <b>Налаштування → Відео → Режим екрану: Вікно без рамки (Borderless)</b>. Overlay — це окреме вікно
              поверх гри, тому в ексклюзивному повноекранному режимі його не видно.
            </li>
            <li>
              Steam → Dota 2 → Властивості → Параметри запуску: додай <code>-condebug</code>. Тоді Dota пише
              <code> console.log</code>, з якого Overfox бере склад лобі.
            </li>
            <li>
              Додатково встав <b>Steam Web API ключ</b> у налаштуваннях: так з'являються ще й герої всіх гравців.
            </li>
            <li>Перезапусти Dota. Коли знайдеться гра, зліва з'явиться іконка лисиці.</li>
          </ol>
          <p className="muted small">
            Overfox нічого не впроваджує в гру й не читає її пам'ять. Він використовує тільки офіційний GSI, текстові логи
            та публічні API (Steam, OpenDota).
          </p>
        </div>

        <SettingsForm settings={state.settings} />
        <ManualPlayers settings={state.settings} />
      </div>

      <div className="card">
        <h2>Поточна гра</h2>
        <MatchTable state={state} />
      </div>

      <details className="card">
        <summary>Журнал подій ({state.logs.length})</summary>
        <pre className="logs">{state.logs.slice().reverse().join('\n')}</pre>
      </details>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
