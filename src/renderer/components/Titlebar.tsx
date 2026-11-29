import { useState } from 'react'
import { Activity, Bell, Gamepad2, Minus, Square, X } from 'lucide-react'
import { t } from '../lib/i18n'
import { api, isMock } from '../lib/api'
import { unreadCount, useLauncher } from '../store'
import { NotificationCenter } from './NotificationCenter'

export function Titlebar(): JSX.Element {
  const { notifications, gameStatuses, gameMetrics, state } = useLauncher()
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [gamesOpen, setGamesOpen] = useState(false)
  const unread = unreadCount(notifications)
  const running = Object.entries(gameStatuses)
    .filter(([, status]) => status === 'running' || status === 'starting')
    .map(([id, status]) => ({ profile: state?.profiles.find((entry) => entry.id === id), id, status }))

  return (
    <div className="drag-region flex h-11 shrink-0 items-center justify-between border-b border-white/[0.05] bg-ink-950/60 px-4 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <img src="./logo.png" alt="" className="h-5 w-5 shrink-0 object-contain" />
        <span className="text-xs font-bold tracking-wide text-slate-300">LUMEN LAUNCHER</span>
        {isMock && <span className="rounded border border-iris-400/30 bg-iris-500/10 px-1.5 py-0.5 text-[9px] font-bold text-iris-400">DEMO</span>}
      </div>
      <div className="no-drag flex items-center gap-1">
        <button
          data-games-toggle
          onClick={() => { setGamesOpen((open) => !open); setNotificationsOpen(false) }}
          className={`relative flex h-7 w-9 items-center justify-center rounded-md transition ${
            gamesOpen ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
          aria-label={t('Запущенные игры')}
          aria-expanded={gamesOpen}
        >
          <Gamepad2 size={15} />
          {running.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-mint-500 px-1 text-[9px] font-bold text-white shadow">
              {running.length > 9 ? '9+' : running.length}
            </span>
          )}
        </button>
        <button
          data-notification-toggle
          onClick={() => { setNotificationsOpen((open) => !open); setGamesOpen(false) }}
          className={`relative flex h-7 w-9 items-center justify-center rounded-md transition ${
            notificationsOpen ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
          aria-label={t('Уведомления')}
          aria-expanded={notificationsOpen}
        >
          <Bell size={15} />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-iris-500 px-1 text-[9px] font-bold text-white shadow">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
        <span className="mx-1 h-4 w-px bg-white/10" />
        <button
          onClick={() => void api.windowAction('minimize')}
          className="flex h-7 w-9 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/10 hover:text-white"
          aria-label={t("Свернуть")}
        >
          <Minus size={15} />
        </button>
        <button
          onClick={() => void api.windowAction('maximize')}
          className="flex h-7 w-9 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/10 hover:text-white"
          aria-label={t("Развернуть")}
        >
          <Square size={12} />
        </button>
        <button
          onClick={() => void api.windowAction('close')}
          className="flex h-7 w-9 items-center justify-center rounded-md text-slate-500 transition hover:bg-rose-500/20 hover:text-rose-300"
          aria-label={t("Закрыть")}
        >
          <X size={15} />
        </button>
      </div>
      {gamesOpen && (
        <div className="panel absolute right-11 top-9 z-50 w-80 p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t('Играют сейчас')}</span>
            <button onClick={() => setGamesOpen(false)} className="text-slate-500 hover:text-white" aria-label={t('Закрыть')}>
              <X size={13} />
            </button>
          </div>
          {running.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-500">{t('Нет запущенных игр')}</p>
          ) : (
            <div className="space-y-1.5">
              {running.map(({ id, profile, status }) => {
                const metrics = gameMetrics[id]
                const uptime = metrics ? Math.max(0, Math.floor((Date.now() - metrics.startedAt) / 60000)) : 0
                return (
                  <div key={id} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-white">{profile?.name ?? id}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-500">
                        <span>{status === 'starting' ? t('Запуск...') : t('Игра запущена')}</span>
                        {metrics && (
                          <span className="inline-flex items-center gap-1 text-mint-300">
                            <Activity size={10} />
                            {t('{cpu}% · {memory} МБ · {minutes} мин', { cpu: metrics.cpuPercent, memory: metrics.memoryMb, minutes: uptime })}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => void api.stopProfile(id)}
                      className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                      aria-label={t('Остановить эту игру')}
                    >
                      <Square size={12} fill="currentColor" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
          <button
            onClick={() => void api.stopGame()}
            disabled={running.length === 0}
            className="mt-3 w-full rounded-lg border border-white/10 py-1.5 text-[11px] font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
          >
            {t('Остановить все игры')}
          </button>
        </div>
      )}
      {notificationsOpen && <NotificationCenter onClose={() => setNotificationsOpen(false)} />}
    </div>
  )
}
