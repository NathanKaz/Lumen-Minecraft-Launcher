import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, RefreshCw, Route } from 'lucide-react'
import { t } from '../lib/i18n'
import { api } from '../lib/api'
import { useLauncher } from '../store'
import { Button, Select, Spinner } from './ui'
import type { LoaderType, MigrationPreview, Profile } from '@shared/types'

const LOADERS: Array<{ value: LoaderType; label: string }> = [
  { value: 'vanilla', label: 'Vanilla' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'forge', label: 'Forge' },
  { value: 'neoforge', label: 'NeoForge' }
]

function suggestedLoader(current: LoaderType): LoaderType {
  if (current === 'fabric') return 'forge'
  if (current === 'vanilla') return 'fabric'
  return 'fabric'
}

/** Guided loader/version switch with a compatibility preview and world backup. */
export function MigrationPanel({ profile }: { profile: Profile }): JSX.Element {
  const { versions, state, refresh, pushToast } = useLauncher()
  const [loader, setLoader] = useState<LoaderType>(() => suggestedLoader(profile.loader))
  const [versionId, setVersionId] = useState(profile.versionId)
  const [preview, setPreview] = useState<MigrationPreview | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setLoader(suggestedLoader(profile.loader))
    setVersionId(profile.versionId)
    setPreview(null)
  }, [profile.id, profile.loader, profile.versionId])

  const versionOptions = useMemo(() => {
    const ids = [
      profile.versionId,
      versions?.latest.release,
      ...(state?.installedVersions ?? []),
      ...(versions?.versions.slice(0, 60).map((version) => version.id) ?? [])
    ]
    return [...new Set(ids.filter(Boolean) as string[])].map((id) => ({ value: id, label: id }))
  }, [profile.versionId, versions, state?.installedVersions])

  const check = async () => {
    setBusy(true)
    try {
      setPreview(await api.previewMigration(profile.id, loader, versionId))
    } catch {
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const apply = async () => {
    setBusy(true)
    try {
      await api.applyMigration(profile.id, loader, versionId)
      await refresh()
      setPreview(null)
      pushToast('success', t('Сборка переведена на {loader} {version}', {
        loader: loader.toUpperCase(),
        version: versionId
      }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-bold text-white"><Route size={17} className="text-iris-400" /> {t('Смена загрузчика')}</div>
        <p className="mt-1 text-[11px] text-slate-500">
          {t('Перед сменой загрузчика создаётся копия миров, а несовместимые моды отключаются.')}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="label mb-1.5">{t('Новый загрузчик')}</div>
          <Select value={loader} onChange={(value) => { setLoader(value as LoaderType); setPreview(null) }} options={LOADERS} />
        </div>
        <div>
          <div className="label mb-1.5">{t('Версия Minecraft')}</div>
          <Select value={versionId} onChange={(value) => { setVersionId(value); setPreview(null) }} options={versionOptions} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void check()} disabled={busy}>
          {busy ? <Spinner size={14} /> : <RefreshCw size={14} />} {t('Проверить миграцию')}
        </Button>
        {preview && (
          <Button variant="primary" onClick={() => void apply()} disabled={busy}>
            <Route size={14} /> {t('Сменить загрузчик')}
          </Button>
        )}
        <span className="text-[11px] text-slate-500">
          {profile.loader.toUpperCase()} {profile.versionId} → {loader.toUpperCase()} {versionId}
        </span>
      </div>

      {preview && (
        <div className={`rounded-xl border p-4 text-xs ${
          preview.incompatibleCount
            ? 'border-amber-400/30 bg-amber-400/[0.05] text-amber-200'
            : 'border-mint-400/30 bg-mint-400/[0.05] text-mint-300'
        }`}>
          <div className="flex items-center gap-2 font-semibold">
            {preview.incompatibleCount ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            {preview.summary}
          </div>
          {preview.mods.filter((mod) => mod.enabled && !mod.compatible).length > 0 && (
            <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-2">
              {preview.mods.filter((mod) => mod.enabled && !mod.compatible).map((mod) => (
                <div key={mod.fileName} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-slate-200">{mod.name}</span>
                  <span className="font-mono text-[10px] text-amber-300/80">
                    {mod.loaders.length ? mod.loaders.join(', ') : t('неизвестно')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
