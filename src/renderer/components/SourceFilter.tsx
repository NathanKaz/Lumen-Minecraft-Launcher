import { KeyRound } from 'lucide-react'
import { t } from '../lib/i18n'
import { isMock } from '../lib/api'
import { useLauncher } from '../store'
import { Badge } from './ui'
import type { CatalogProjectSource, CatalogSourceFilter } from '@shared/types'

/** Shared source switch used by every mod/modpack/world/pack catalog. */
export function SourceFilter({
  value,
  onChange,
  note
}: {
  value: CatalogSourceFilter
  onChange: (source: CatalogSourceFilter) => void
  note?: string
}): JSX.Element {
  const { state, setPage } = useLauncher()
  const needsKey = value === 'curseforge' && !isMock && !state?.settings.curseforgeApiKey?.trim()
  const options: Array<{ value: CatalogSourceFilter; label: string; title: string }> = [
    { value: 'all', label: t('Все'), title: t('Все источники') },
    { value: 'modrinth', label: 'Modrinth', title: t('Только Modrinth') },
    { value: 'curseforge', label: 'CurseForge', title: t('Только CurseForge') }
  ]

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg border border-white/[0.07] bg-white/[0.03] p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
              value === option.value ? 'bg-mint-400/15 text-mint-300' : 'text-slate-500 hover:text-slate-200'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {needsKey && (
        <button
          onClick={() => setPage('settings')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-2.5 py-1 text-[10px] font-semibold text-amber-300 transition hover:border-amber-400/50"
        >
          <KeyRound size={12} /> {t('Настроить ключ CurseForge')}
        </button>
      )}
      {note && <span className="text-[10px] text-slate-600">{note}</span>}
    </div>
  )
}

/** Small source label shown on catalog cards. */
export function SourceBadge({ source }: { source?: CatalogProjectSource }): JSX.Element | null {
  if (!source) return null
  return (
    <Badge tone={source === 'curseforge' ? 'amber' : 'mint'}>
      {source === 'curseforge' ? 'CurseForge' : 'Modrinth'}
    </Badge>
  )
}
