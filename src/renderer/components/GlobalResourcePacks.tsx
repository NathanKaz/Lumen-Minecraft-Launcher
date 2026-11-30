import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Layers, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { formatSize, t } from '../lib/i18n'
import { useLauncher } from '../store'
import { Badge, Button, Spinner, Toggle } from './ui'
import type { GlobalResourcePack } from '@shared/types'

interface BuildOption {
  id: string
  label: string
  account?: string
}

/** Resource packs applied to every instance, with per-build exceptions. */
export function GlobalResourcePacks(): JSX.Element {
  const { state, pushToast } = useLauncher()
  const [packs, setPacks] = useState<GlobalResourcePack[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      setPacks(await api.listGlobalPacks())
    } catch {
      setPacks([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const builds = useMemo<BuildOption[]>(() => {
    if (!state) return []
    const seen = new Map<string, BuildOption>()
    const add = (profile: { id: string; name: string; versionId: string }, account?: string) => {
      if (seen.has(profile.id)) return
      seen.set(profile.id, { id: profile.id, label: `${profile.name} · ${profile.versionId}`, account })
    }
    for (const account of state.accounts ?? []) {
      for (const profile of account.profiles ?? []) add(profile, account.name)
    }
    for (const profile of state.profiles ?? []) add(profile, state.account?.name)
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label))
  }, [state])

  const accountCount = new Set(builds.map((build) => build.account).filter(Boolean)).size
  const buildIds = useMemo(() => new Set(builds.map((build) => build.id)), [builds])

  const excludedFor = (pack: GlobalResourcePack): string[] =>
    pack.excludedProfileIds.filter((id) => buildIds.has(id))

  const add = async () => {
    setBusy(true)
    try {
      await api.addGlobalPack()
      await load()
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (pack: GlobalResourcePack, enabled: boolean) => {
    setPacks((current) => current.map((entry) => entry.fileName === pack.fileName ? { ...entry, enabled } : entry))
    try {
      await api.toggleGlobalPack(pack.fileName, enabled)
    } catch {
      await load()
    }
  }

  const remove = async (pack: GlobalResourcePack) => {
    if (!window.confirm(t('Удалить общий набор ресурсов «{name}»?', { name: pack.name }))) return
    setBusy(true)
    try {
      await api.deleteGlobalPack(pack.fileName)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const saveExclusions = async (pack: GlobalResourcePack, excludedProfileIds: string[]) => {
    setPacks((current) => current.map((entry) =>
      entry.fileName === pack.fileName ? { ...entry, excludedProfileIds } : entry
    ))
    try {
      await api.setGlobalPackExclusions(pack.fileName, excludedProfileIds)
    } catch {
      await load()
    }
  }

  const setExcluded = (pack: GlobalResourcePack, profileId: string, excluded: boolean) => {
    const next = excluded
      ? [...new Set([...pack.excludedProfileIds, profileId])]
      : pack.excludedProfileIds.filter((id) => id !== profileId)
    void saveExclusions(pack, next)
  }

  return (
    <div className="panel p-5 lg:col-span-2">
      <div className="mb-4 flex items-center gap-2">
        <Layers size={18} className="text-mint-400" />
        <h3 className="text-sm font-bold text-white">{t('Общие наборы ресурсов')}</h3>
      </div>
      <p className="mb-4 text-[11px] leading-relaxed text-slate-500">
        {t('Общие ресурспаки добавляются во все сборки автоматически. Для каждой сборки можно задать исключение.')}
      </p>

      <div className="mb-3 flex justify-end">
        <Button onClick={() => void add()} disabled={busy}>
          {busy ? <Spinner size={14} /> : <Plus size={15} />} {t('Добавить набор')}
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8"><Spinner size={20} /></div>
      ) : packs.length ? (
        <div className="space-y-2">
          {packs.map((pack) => {
            const excluded = excludedFor(pack)
            const applied = Math.max(0, builds.length - excluded.length)
            const open = expanded === pack.fileName
            return (
              <div key={pack.fileName} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Layers size={17} className={pack.enabled ? 'text-mint-400' : 'text-slate-600'} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-100">{pack.name}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {formatSize(pack.size)} · <span className="font-mono">{pack.fileName}</span>
                      </div>
                    </div>
                    <Badge tone={pack.enabled ? 'mint' : 'slate'}>{pack.enabled ? t('Включён') : t('Отключён')}</Badge>
                    <Badge tone="iris">{t('Сборок: {count}', { count: applied })}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button onClick={() => setExpanded(open ? null : pack.fileName)}>
                      <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} />
                      {t('Исключения')}{excluded.length ? ` (${excluded.length})` : ''}
                    </Button>
                    <Toggle checked={pack.enabled} onChange={() => void toggle(pack, !pack.enabled)} />
                    <Button variant="danger" onClick={() => void remove(pack)} disabled={busy}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>

                {open && (
                  <div className="mt-3 space-y-1.5 rounded-xl border border-white/[0.05] bg-black/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        {t('Не применять в этих сборках')}
                      </span>
                      {excluded.length > 0 && (
                        <button
                          type="button"
                          className="text-[10px] font-semibold text-mint-400 hover:text-mint-300"
                          onClick={() => void saveExclusions(pack, [])}
                        >
                          {t('Применять во всех')}
                        </button>
                      )}
                    </div>
                    {builds.length ? builds.map((build) => (
                      <label
                        key={build.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-white/[0.04]"
                      >
                        <input
                          type="checkbox"
                          checked={pack.excludedProfileIds.includes(build.id)}
                          onChange={(event) => setExcluded(pack, build.id, event.target.checked)}
                          className="accent-mint-400"
                        />
                        <span className="min-w-0 flex-1 truncate text-slate-200">{build.label}</span>
                        {accountCount > 1 && build.account && (
                          <span className="shrink-0 text-[10px] text-slate-600">{build.account}</span>
                        )}
                        <span className={`shrink-0 text-[10px] ${pack.excludedProfileIds.includes(build.id) ? 'text-amber-300' : 'text-slate-500'}`}>
                          {pack.excludedProfileIds.includes(build.id) ? t('Исключён') : t('Применяется')}
                        </span>
                      </label>
                    )) : (
                      <p className="text-[11px] text-slate-500">{t('Сборок пока нет')}</p>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-slate-500">
          {t('Добавьте .zip с набором ресурсов — он появится во всех сборках.')}
        </div>
      )}
    </div>
  )
}
