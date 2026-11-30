import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Copy, Download, FolderOpen, Globe2, Pencil, RefreshCw, Search, Trash2, X
} from 'lucide-react'
import { formatSize, getLocale, t } from '../lib/i18n'
import { api } from '../lib/api'
import { useLauncher } from '../store'
import { Badge, Button, EmptyState, SectionHeader, Select, Spinner } from '../components/ui'
import type { WorldInfo } from '@shared/types'

const ALL = 'all'

function formatDate(value?: number): string {
  if (!value) return ''
  return new Date(value).toLocaleDateString(getLocale() === 'ru' ? 'ru-RU' : 'en-US')
}

function worldKey(world: WorldInfo): string {
  return `${world.profileId ?? ''}/${world.dirName}`
}

/** Global worlds tab: every save from every instance with build/version filters. */
export function AllWorlds(): JSX.Element {
  const { state, busy, setBusy, openProfile, setProfileSection } = useLauncher()
  const [worlds, setWorlds] = useState<WorldInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [profileFilter, setProfileFilter] = useState(ALL)
  const [versionFilter, setVersionFilter] = useState(ALL)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [copySource, setCopySource] = useState<WorldInfo | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setWorlds(await api.listAllWorlds())
    } catch {
      setWorlds([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
      await load()
    } finally {
      setBusy(false)
    }
  }

  const versions = useMemo(
    () => Array.from(new Set(worlds.map((world) => world.version).filter(Boolean)))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true })),
    [worlds]
  )

  const normalized = query.trim().toLowerCase()
  const filtered = worlds.filter((world) => {
    if (profileFilter !== ALL && world.profileId !== profileFilter) return false
    if (versionFilter !== ALL && world.version !== versionFilter) return false
    if (!normalized) return true
    return `${world.name} ${world.dirName} ${world.profileName ?? ''} ${world.version}`
      .toLowerCase()
      .includes(normalized)
  })

  const profileOptions = [
    { value: ALL, label: t('Все сборки') },
    ...(state?.profiles ?? []).map((profile) => ({ value: profile.id, label: profile.name }))
  ]
  const versionOptions = [
    { value: ALL, label: t('Все версии') },
    ...versions.map((version) => ({ value: version, label: `Minecraft ${version}` }))
  ]

  const profileIdOf = (world: WorldInfo): string | undefined =>
    world.profileId ?? state?.profiles[0]?.id

  /** Opens the owning instance directly on its worlds tab. */
  const openOwningInstance = (world: WorldInfo) => {
    const profileId = profileIdOf(world)
    if (!profileId) return
    void openProfile(profileId).then(() => setProfileSection('worlds'))
  }

  const saveRename = (world: WorldInfo) => void run(async () => {
    const profileId = profileIdOf(world)
    if (!profileId) return
    await api.renameWorld(profileId, world.dirName, renameValue)
    setRenaming(null)
  })

  return (
    <div className="mx-auto max-w-[1180px]">
      <SectionHeader
        title={t('Все миры')}
        subtitle={t('Миры из всех сборок в одном месте. Нажмите на мир, чтобы открыть его сборку. Фильтруйте по сборке и версии Minecraft или ищите по названию.')}
        action={
          <Button onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> {t('Обновить')}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[280px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input py-2.5 pl-9 text-xs"
            placeholder={t('Поиск миров')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Select value={profileFilter} onChange={setProfileFilter} options={profileOptions} className="w-52" />
        <Select value={versionFilter} onChange={setVersionFilter} options={versionOptions} className="w-44" />
        <span className="ml-auto text-[11px] text-slate-600">
          {t('Миров найдено: {count}', { count: filtered.length })}
        </span>
      </div>

      {loading && !worlds.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="panel shimmer h-56 animate-shimmer" />)}
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((world, index) => {
            const key = worldKey(world)
            return (
              <motion.div
                key={key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index, 12) * 0.03 }}
                className={`panel overflow-hidden transition ${world.profileId ? 'cursor-pointer hover:border-mint-400/30' : ''}`}
                role={world.profileId ? 'button' : undefined}
                tabIndex={world.profileId ? 0 : undefined}
                title={world.profileId
                  ? t('Открыть сборку «{name}»', { name: world.profileName ?? '' })
                  : undefined}
                onClick={() => openOwningInstance(world)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openOwningInstance(world)
                  }
                }}
              >
                <div className="relative h-24 overflow-hidden bg-gradient-to-br from-mint-500/20 via-ink-800 to-iris-600/30">
                  {world.iconUrl && <img src={world.iconUrl} alt="" className="h-full w-full object-cover opacity-80" />}
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-800 to-transparent" />
                  <div className="absolute bottom-3 left-4"><Badge tone="mint"><Globe2 size={11} /> {t('Мир')}</Badge></div>
                  {world.profileName && (
                    <div className="absolute bottom-3 right-4 max-w-[55%] truncate">
                      <Badge>{world.profileName}</Badge>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  {renaming === key ? (
                    <div
                      className="flex gap-2"
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <input
                        className="input py-1.5 text-xs"
                        autoFocus
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') saveRename(world)
                          if (event.key === 'Escape') setRenaming(null)
                        }}
                      />
                      <Button onClick={() => saveRename(world)}>{t('Сохранить')}</Button>
                    </div>
                  ) : (
                    <div className="truncate text-sm font-bold text-white" title={world.name}>{world.name}</div>
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    {world.version ? <Badge tone="iris">{world.version}</Badge> : null}
                    <span>{formatSize(world.size)}</span>
                    {world.lastPlayed ? <span>· {formatDate(world.lastPlayed)}</span> : null}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2" onClick={(event) => event.stopPropagation()}>
                    <Button
                      title={t('Открыть папку')}
                      onClick={() => void api.openFolder('saves', world.profileId)}
                    ><FolderOpen size={14} /> {t('Папка')}</Button>
                    <Button
                      title={t('Экспорт мира')}
                      disabled={busy}
                      onClick={() => {
                        const profileId = profileIdOf(world)
                        if (!profileId) return
                        void run(async () => { await api.exportWorld(profileId, world.dirName) })
                      }}
                    ><Download size={14} /> {t('Экспорт')}</Button>
                    <Button
                      title={t('Переименовать')}
                      disabled={busy}
                      onClick={() => {
                        setRenaming(key)
                        setRenameValue(world.name)
                      }}
                    ><Pencil size={14} /> {t('Имя')}</Button>
                    <Button
                      title={t('Копировать в сборку')}
                      disabled={busy}
                      onClick={() => setCopySource(world)}
                    ><Copy size={14} /> {t('Копия')}</Button>
                  </div>
                  <Button
                    variant="danger"
                    className="mt-2 w-full"
                    disabled={busy}
                    onClick={(event) => {
                      event.stopPropagation()
                      const profileId = profileIdOf(world)
                      if (!profileId) return
                      void run(async () => { await api.deleteWorld(profileId, world.dirName) })
                    }}
                  ><Trash2 size={14} /> {t('Удалить')}</Button>
                </div>
              </motion.div>
            )
          })}
        </div>
      ) : (
        <EmptyState
          icon={<Globe2 size={22} />}
          title={worlds.length ? t('Миры не найдены') : t('Миров пока нет')}
          description={worlds.length
            ? t('Измените фильтры или поисковый запрос.')
            : t('Создайте мир в любой сборке или импортируйте архив мира.')}
          action={!worlds.length
            ? <Button onClick={() => void load()}><RefreshCw size={15} /> {t('Обновить')}</Button>
            : undefined}
        />
      )}

      {busy && <div className="fixed bottom-6 left-1/2 -translate-x-1/2"><Spinner /></div>}

      {copySource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={() => setCopySource(null)}>
          <div className="panel w-full max-w-md p-5" onMouseDown={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">{t('Копировать мир в сборку')}</h3>
              <button onClick={() => setCopySource(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"><X size={18} /></button>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {(state?.profiles ?? []).filter((item) => item.id !== copySource.profileId).map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    const profileId = profileIdOf(copySource)
                    if (!profileId) return
                    void run(async () => {
                      await api.copyWorld(profileId, copySource.dirName, item.id)
                      setCopySource(null)
                    })
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-left text-xs text-slate-200 transition hover:border-mint-400/30"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="text-[10px] text-slate-500">{item.versionId} · {item.loader}</span>
                </button>
              ))}
              {(state?.profiles.length ?? 0) <= 1 && (
                <div className="py-6 text-center text-xs text-slate-500">{t('Других сборок пока нет')}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
