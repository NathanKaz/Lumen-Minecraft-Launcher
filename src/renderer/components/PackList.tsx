import { useEffect, useState, type DragEvent } from 'react'
import { ArrowDownUp, Check, GripVertical, Layers, RefreshCw, Search, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { formatSize, t } from '../lib/i18n'
import { useLauncher } from '../store'
import { Badge, Button, Select, Spinner, Toggle } from './ui'
import type { PackInfo, PackKind, PackUpdateInfo } from '@shared/types'

type StatusFilter = 'all' | 'enabled' | 'disabled'

/** Installed packs with search, bulk actions, update checks and priority drag-and-drop. */
export function PackList({
  profileId,
  kind,
  packs,
  loading,
  busy,
  onChange,
  onReload,
  onToggle,
  onRemove
}: {
  profileId: string
  kind: PackKind
  packs: PackInfo[]
  loading: boolean
  busy: boolean
  onChange: (packs: PackInfo[]) => void
  onReload: () => Promise<void>
  onToggle: (pack: PackInfo, enabled: boolean) => Promise<void>
  onRemove: (pack: PackInfo) => Promise<void>
}): JSX.Element {
  const { pushToast } = useLauncher()
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [updates, setUpdates] = useState<PackUpdateInfo[]>([])
  const [checking, setChecking] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [picked, setPicked] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)

  useEffect(() => {
    setQuery('')
    setStatus('all')
    setPicked([])
    setUpdates([])
  }, [profileId, kind])

  const reorderable = kind === 'resource'
  const filtering = Boolean(query.trim()) || status !== 'all'
  const visible = packs.filter((pack) => {
    const needle = query.trim().toLowerCase()
    const matchesQuery = !needle || `${pack.name} ${pack.fileName} ${pack.source ?? ''}`.toLowerCase().includes(needle)
    const matchesStatus = status === 'all' || (status === 'enabled' ? pack.enabled : !pack.enabled)
    return matchesQuery && matchesStatus
  })
  const selectableNames = visible.filter((pack) => !pack.system && !pack.global).map((pack) => pack.fileName)

  const checkUpdates = async () => {
    setChecking(true)
    try {
      const found = await api.checkPackUpdates(profileId, kind)
      setUpdates(found)
      setSelected(found.map((update) => update.fileName))
    } finally {
      setChecking(false)
    }
  }

  const updateSelected = async () => {
    setUpdating(true)
    try {
      for (const fileName of selected) await api.updatePack(profileId, kind, fileName)
      await onReload()
      await checkUpdates()
    } finally {
      setUpdating(false)
    }
  }

  const updateAll = async () => {
    setUpdating(true)
    try {
      const count = await api.updateAllPacks(profileId, kind)
      await onReload()
      setUpdates([])
      setSelected([])
      if (count > 0) pushToast('success', t('Обновлено паков: {count}', { count }))
    } finally {
      setUpdating(false)
    }
  }

  const setEnabledSelected = async (enabled: boolean) => {
    if (!picked.length) return
    setBulkBusy(true)
    try {
      await api.setPacksEnabled(profileId, kind, picked, enabled)
      await onReload()
      setPicked([])
    } finally {
      setBulkBusy(false)
    }
  }

  const deleteSelected = async () => {
    if (!picked.length || !window.confirm(t('Удалить выбранные паки?'))) return
    setBulkBusy(true)
    try {
      await api.deletePacks(profileId, kind, picked)
      await onReload()
      setPicked([])
      setUpdates((current) => current.filter((update) => !picked.includes(update.fileName)))
    } finally {
      setBulkBusy(false)
    }
  }

  const drop = (event: DragEvent, target: string) => {
    event.preventDefault()
    setDropTarget(null)
    if (!dragging || dragging === target) return
    const next = [...packs]
    const from = next.findIndex((pack) => pack.fileName === dragging)
    const to = next.findIndex((pack) => pack.fileName === target)
    if (from < 0 || to < 0) return
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onChange(next.map((pack, index) => ({ ...pack, order: index })))
    setDragging(null)
    void api.reorderPacks(profileId, kind, next.map((pack) => pack.fileName)).catch(() => void onReload())
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void checkUpdates()} disabled={checking || busy || updating}>
            {checking ? <Spinner size={14} /> : <RefreshCw size={14} />} {t('Проверить обновления')}
          </Button>
          {updates.length > 0 && (
            <Button onClick={() => void updateAll()} disabled={updating || busy}>
              {updating ? <Spinner size={14} /> : <RefreshCw size={14} />} {t('Обновить все')} ({updates.length})
            </Button>
          )}
        </div>
        {reorderable && packs.length > 1 && !filtering && (
          <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-500">
            <ArrowDownUp size={12} /> {t('Перетащите паки: последний имеет наивысший приоритет')}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
          <input
            className="input pl-9"
            placeholder={t('Поиск по пакам')}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPicked([]) }}
          />
        </div>
        <Select
          className="w-40"
          value={status}
          onChange={(value) => { setStatus(value as StatusFilter); setPicked([]) }}
          options={[
            { value: 'all', label: t('Все') },
            { value: 'enabled', label: t('Включённые') },
            { value: 'disabled', label: t('Отключённые') }
          ]}
        />
      </div>

      {packs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-300">
            <input
              type="checkbox"
              checked={selectableNames.length > 0 && picked.length === selectableNames.length}
              onChange={() => setPicked(picked.length === selectableNames.length ? [] : selectableNames)}
              className="accent-mint-400"
            />
            {t('Выбрать все')}
          </label>
          <span className="text-[10px] text-slate-500">{t('Выбрано паков: {count}', { count: picked.length })}</span>
          {picked.length > 0 && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Button onClick={() => void setEnabledSelected(true)} disabled={bulkBusy || busy}>
                <Check size={13} /> {t('Включить выбранные')}
              </Button>
              <Button onClick={() => void setEnabledSelected(false)} disabled={bulkBusy || busy}>
                {t('Отключить выбранные')}
              </Button>
              <Button variant="danger" onClick={() => void deleteSelected()} disabled={bulkBusy || busy}>
                <Trash2 size={13} /> {t('Удалить выбранные')}
              </Button>
            </div>
          )}
        </div>
      )}

      {updates.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-iris-400/20 bg-iris-500/[0.05] p-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-iris-300">{t('Доступны обновления')}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="text-[10px] font-semibold text-iris-300 hover:text-iris-200" onClick={() => setSelected(updates.map((update) => update.fileName))}>
                {t('Выбрать все')}
              </button>
              <button type="button" className="text-[10px] font-semibold text-slate-500 hover:text-slate-300" onClick={() => setSelected([])}>
                {t('Снять выделение')}
              </button>
              {selected.length > 0 && (
                <Button onClick={() => void updateSelected()} disabled={updating || busy}>
                  {updating ? <Spinner size={12} /> : <RefreshCw size={12} />} {t('Обновить выбранные')} ({selected.length})
                </Button>
              )}
            </div>
          </div>
          {updates.map((update) => (
            <label key={update.fileName} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-white/[0.04]">
              <input
                type="checkbox"
                checked={selected.includes(update.fileName)}
                onChange={() => setSelected((current) => current.includes(update.fileName)
                  ? current.filter((fileName) => fileName !== update.fileName)
                  : [...current, update.fileName])}
                className="accent-iris-400"
              />
              <span className="min-w-0 flex-1 truncate text-slate-200">{update.name}</span>
              <span className="shrink-0 font-mono text-[10px] text-slate-500">
                {update.currentVersion} → {update.latestVersion}
              </span>
              <span className="shrink-0 text-[10px] text-iris-300">{update.source === 'curseforge' ? 'CurseForge' : 'Modrinth'}</span>
            </label>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8"><Spinner size={20} /></div>
      ) : visible.length ? (
        <div className="space-y-2">
          {visible.map((pack) => (
            <div
              key={pack.fileName}
              draggable={reorderable && !filtering && !pack.system && !pack.global}
              onDragStart={(event) => { setDragging(pack.fileName); event.dataTransfer.effectAllowed = 'move' }}
              onDragOver={(event) => { if (reorderable && !filtering) { event.preventDefault(); setDropTarget(pack.fileName) } }}
              onDragLeave={() => setDropTarget((current) => current === pack.fileName ? null : current)}
              onDrop={(event) => drop(event, pack.fileName)}
              onDragEnd={() => { setDragging(null); setDropTarget(null) }}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white/[0.02] p-3 transition ${
                dropTarget === pack.fileName ? 'border-mint-400/50 bg-mint-400/[0.06]' : 'border-white/[0.06]'
              } ${dragging === pack.fileName ? 'opacity-50' : ''}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {(reorderable || !pack.system) && (
                  reorderable && !filtering && !pack.system && !pack.global
                    ? <GripVertical size={15} className="shrink-0 cursor-grab text-slate-600" />
                    : <input
                        type="checkbox"
                        checked={picked.includes(pack.fileName)}
                        disabled={pack.system || pack.global}
                        onChange={() => setPicked((current) => current.includes(pack.fileName)
                          ? current.filter((fileName) => fileName !== pack.fileName)
                          : [...current, pack.fileName])}
                        className="accent-mint-400"
                      />
                )}
                <Layers size={17} className={pack.enabled ? 'text-mint-400' : 'text-slate-600'} />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-100">{pack.name}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{formatSize(pack.size)} · <span className="font-mono">{pack.fileName}</span></div>
                </div>
                {pack.enabled && <Badge tone="mint">{t('Включён')}</Badge>}
                {pack.global
                  ? <Badge tone="iris">{t('Общий')}</Badge>
                  : pack.system
                    ? <Badge>{t('Системный')}</Badge>
                    : pack.source && <Badge tone="iris">{pack.source === 'curseforge' ? 'CurseForge' : 'Modrinth'}</Badge>}
              </div>
              <div className="flex items-center gap-3">
                {pack.system ? (
                  <span className="text-[10px] text-slate-600">{t('Создаётся автоматически')}</span>
                ) : pack.global ? (
                  <span className="text-[10px] text-slate-600">{t('Управляется в общих ресурспаках')}</span>
                ) : (
                  <>
                    <Toggle checked={pack.enabled} onChange={() => void onToggle(pack, !pack.enabled)} />
                    <Button onClick={() => void onRemove(pack)} disabled={busy || updating}><Trash2 size={14} /></Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-slate-500">
          {packs.length ? t('Паки не найдены.') : t(kind === 'resource' ? 'Наборов ресурсов пока нет.' : 'Наборов шейдеров пока нет.')}
        </div>
      )}

      {selected.length > 0 && updates.length > 0 && (
        <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
          <Check size={11} /> {t('Выбрано паков для обновления: {count}', { count: selected.length })}
        </div>
      )}
    </div>
  )
}
