import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { t } from '../lib/i18n'
import { motion } from 'framer-motion'
import {
  Activity, Bookmark, Boxes, Check, ChevronRight, Copy, Download, FolderOpen, GitCompare, GripVertical,
  LayoutGrid, Link2, List, Pencil, Play, Plus, Search, Settings, Smile, Square, Star, Trash2, Unlink, Upload, Users, Wrench
} from 'lucide-react'
import { api } from '../lib/api'
import { effectiveMemory, isProfileInstalled, profileTags, sortProfiles } from '../lib/profiles'
import { useLauncher } from '../store'
import { Badge, Button, EmptyState, Modal, SectionHeader, Select, Spinner } from '../components/ui'
import { InstanceCompare } from '../components/InstanceCompare'
import { InstallProgress } from '../components/InstallProgress'
import { ProfileFields } from '../components/ProfileFields'
import { ProfileIcon } from '../components/ProfileIcon'
import { InstanceSignals } from '../components/InstanceSignals'
import { ContextMenu, type ContextMenuState } from '../components/ContextMenu'
import type { BuildGroup, ImportCandidate, ImportSource, Profile } from '@shared/types'
import { defaultProfileName } from '@shared/naming'

const DRAG_TYPE = 'application/x-lumen-profile'

const emptyProfile = (version: string): Profile => ({
  id: crypto.randomUUID(),
  name: defaultProfileName(version, 'fabric'),
  versionId: version,
  loader: 'fabric',
  createdAt: Date.now(),
  playtimeMinutes: 0
})

function groupTone(color?: string): 'slate' | 'mint' | 'iris' | 'amber' {
  if (color === 'mint' || color === 'iris' || color === 'amber') return color
  return 'slate'
}

function importSourceLabel(source: ImportSource): string {
  if (source === 'official') return t('Официальный')
  if (source === 'curseforge') return t('CurseForge')
  return t('MultiMC / Prism')
}

function importSourceTone(source: ImportSource): 'slate' | 'mint' | 'iris' | 'amber' {
  if (source === 'official') return 'mint'
  if (source === 'curseforge') return 'amber'
  return 'iris'
}

function RenameField({ value, onCommit, onCancel }: {
  value: string
  onCommit: (value: string) => void
  onCancel: () => void
}): JSX.Element {
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLInputElement>(null)
  const committed = useRef(false)

  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])

  const commit = () => {
    if (committed.current) return
    committed.current = true
    onCommit(draft)
  }

  return (
    <input
      ref={ref}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') commit()
        if (event.key === 'Escape') {
          committed.current = true
          onCancel()
        }
      }}
      onBlur={commit}
      className="w-full rounded-lg border border-mint-400/50 bg-ink-900 px-2 py-1 text-sm font-bold text-white outline-none ring-2 ring-mint-400/10"
    />
  )
}

export function Instances(): JSX.Element {
  const {
    state, versions, busy, gameStatuses, gameMetrics, setBusy, refresh, pushToast,
    openProfile, removeProfile
  } = useLauncher()
  const [editing, setEditing] = useState<Profile | null>(null)
  const [creating, setCreating] = useState(false)
  const [installing, setInstalling] = useState<string | null>(null)
  const [groupFilter, setGroupFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null)
  const [renamingGroupName, setRenamingGroupName] = useState('')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [fileDropTarget, setFileDropTarget] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [selectMode, setSelectMode] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importCandidates, setImportCandidates] = useState<ImportCandidate[]>([])
  const [importScanning, setImportScanning] = useState(false)
  const [importingId, setImportingId] = useState<string | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateSource, setTemplateSource] = useState('')
  const autoName = useRef(false)

  if (!state) return <Spinner />

  const view = state.settings.instancesView
  const groupsById = new Map(state.groups.map((group) => [group.id, group]))

  const visibleProfiles = sortProfiles(state.profiles.filter((profile) => {
    const matchesGroup =
      groupFilter === 'all' ||
      (groupFilter === 'ungrouped'
        ? !profile.groupId || !groupsById.has(profile.groupId)
        : profile.groupId === groupFilter)
    const normalized = query.trim().toLowerCase()
    const matchesQuery =
      !normalized || `${profile.name} ${profile.versionId} ${profile.loader} ${profileTags(profile).join(' ')} ${profile.notes ?? ''} ${profile.icon ?? ''}`
        .toLowerCase().includes(normalized)
    const matchesFavorite = !favoritesOnly || Boolean(profile.favorite)
    return matchesGroup && matchesQuery && matchesFavorite
  }), state.settings.profileSort)

  // Every group is rendered, including empty ones — they are drop targets too.
  const allSections: Array<{
    id: string
    label: string
    groupId: string | undefined
    items: Profile[]
  }> = [
    ...state.groups.map((group) => ({
      id: group.id,
      label: group.name,
      groupId: group.id as string | undefined,
      items: visibleProfiles.filter((profile) => profile.groupId === group.id)
    })),
    {
      id: 'ungrouped',
      label: t("Без группы"),
      groupId: undefined,
      items: visibleProfiles.filter((profile) => !profile.groupId || !groupsById.has(profile.groupId))
    }
  ]
  const sections = groupFilter === 'all'
    ? allSections
    : allSections.filter((section) => section.id === groupFilter)

  const openCreate = () => {
    const groupId = groupFilter !== 'all' && groupFilter !== 'ungrouped' ? groupFilter : undefined
    setEditing({ ...emptyProfile(versions?.latest.release ?? '1.20.1'), groupId })
    autoName.current = true
    setCreating(true)
  }

  // Keep the suggested `version + loader` name in sync while the user changes
  // those fields, but stop as soon as they type a custom name.
  const changeEditing = (next: Profile) => {
    if (creating && autoName.current && editing) {
      if (next.name !== editing.name) autoName.current = false
      else if (next.versionId !== editing.versionId || next.loader !== editing.loader) {
        setEditing({ ...next, name: defaultProfileName(next.versionId, next.loader) })
        return
      }
    }
    setEditing(next)
  }

  const save = async () => {
    if (!editing) return
    setBusy(true)
    try {
      if (creating) await api.createProfile(editing)
      else await api.updateProfile(editing.id, editing)
      await refresh()
      pushToast('success', creating ? t("Сборка создана") : t("Сборка сохранена"))
      setEditing(null)
      setCreating(false)
    } finally {
      setBusy(false)
    }
  }

  const rename = async (profile: Profile, value: string) => {
    const name = value.trim()
    if (!name || name === profile.name) return
    await api.updateProfile(profile.id, { name })
    await refresh()
    pushToast('success', t("Сборка переименована"))
  }

  const openTemplates = (profileId?: string) => {
    setTemplateSource(profileId ?? state.selectedProfileId ?? state.profiles[0]?.id ?? '')
    setTemplateName(profileId ? state.profiles.find((profile) => profile.id === profileId)?.name ?? '' : '')
    setTemplatesOpen(true)
  }

  const saveAsTemplate = async () => {
    if (!templateSource || !templateName.trim()) return
    setBusy(true)
    try {
      await api.saveTemplate(templateSource, templateName)
      await refresh()
      setTemplateName('')
      pushToast('success', t('Шаблон сохранён'))
    } finally {
      setBusy(false)
    }
  }

  const applyTemplate = async (templateId: string) => {
    setBusy(true)
    try {
      await api.applyTemplate(templateId)
      await refresh()
      setTemplatesOpen(false)
      pushToast('success', t('Сборка создана из шаблона'))
    } finally {
      setBusy(false)
    }
  }

  const removeTemplate = async (templateId: string) => {
    setBusy(true)
    try {
      await api.deleteTemplate(templateId)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const clone = async (profile: Profile) => {
    setBusy(true)
    try {
      await api.cloneProfile(profile.id)
      await refresh()
      pushToast('success', t('Копия сборки создана'))
    } finally {
      setBusy(false)
    }
  }

  const install = async (profile: Profile) => {
    setInstalling(profile.id)
    setBusy(true)
    try {
      await api.installProfile(profile.id)
      await refresh()
      pushToast('success', t('{name}: установка завершена', { name: profile.name }))
    } finally {
      setInstalling(null)
      setBusy(false)
    }
  }

  const launch = async (profile: Profile) => {
    const status = gameStatuses[profile.id]
    if (status === 'running' || status === 'starting') {
      await api.stopProfile(profile.id)
      return
    }
    if (!isProfileInstalled(profile, state)) {
      await install(profile)
      return
    }
    setBusy(true)
    try {
      await api.launch(profile.id)
    } finally {
      setBusy(false)
    }
  }

  const setViewMode = async (mode: 'grid' | 'list') => {
    if (view === mode) return
    await api.setState({ settings: { ...state.settings, instancesView: mode } })
    await refresh()
  }

  const toggleSelected = (profileId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(profileId)) next.delete(profileId)
      else next.add(profileId)
      return next
    })
  }

  const exportSelected = async () => {
    setBusy(true)
    try {
      const path = await api.exportProfiles([...selectedIds])
      if (path) pushToast('success', t('Сборки экспортированы: {path}', { path }))
      else pushToast('info', t('Экспорт отменён'))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const importProfiles = async () => {
    setBusy(true)
    try {
      const count = await api.importProfiles()
      if (count > 0) {
        await refresh()
        pushToast('success', t('Импортировано сборок: {count}', { count }))
      }
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const detectImports = async () => {
    setImportScanning(true)
    try {
      const found = await api.detectImportSources()
      setImportCandidates(found)
      setImportOpen(true)
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setImportScanning(false)
    }
  }

  const importCandidate = async (candidate: ImportCandidate) => {
    setImportingId(candidate.id)
    setBusy(true)
    try {
      const imported = await api.importLauncherProfile(candidate)
      if (imported) {
        await refresh()
        setImportCandidates((current) => current.filter((entry) => entry.id !== candidate.id))
      } else {
        pushToast('error', t('Не удалось импортировать сборку: {name}', { name: candidate.name }))
      }
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setImportingId(null)
      setBusy(false)
    }
  }

  const backupAll = async () => {
    setBusy(true)
    try {
      const count = await api.backupAllProfiles()
      pushToast(count > 0 ? 'success' : 'info', count > 0
        ? t('Создано бэкапов: {count}', { count })
        : t('Бэкапы не созданы: миры не найдены'))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const bulkInstall = async () => {
    const targets = state.profiles.filter((profile) => selectedIds.has(profile.id))
    if (targets.length === 0) return
    setBusy(true)
    try {
      for (const profile of targets) {
        setInstalling(profile.id)
        await api.installProfile(profile.id)
      }
      await refresh()
      pushToast('success', t('Установлено сборок: {count}', { count: targets.length }))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setInstalling(null)
      setBusy(false)
    }
  }

  const bulkDelete = async () => {
    const targets = state.profiles.filter((profile) => selectedIds.has(profile.id))
    if (targets.length === 0) return
    if (!confirm(t('Удалить выбранные сборки? Миры и моды будут удалены безвозвратно.') +
      ` (${t('Выбрано сборок для удаления: {count}', { count: targets.length })})`)) return
    setBusy(true)
    try {
      for (const profile of targets) await api.deleteProfile(profile.id)
      setSelectedIds(new Set())
      await refresh()
      pushToast('success', t('Удалено сборок: {count}', { count: targets.length }))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const addGroup = async () => {
    const name = newGroupName.trim()
    if (!name) return
    const group: BuildGroup = { id: crypto.randomUUID(), name }
    await api.setState({ groups: [...state.groups, group] })
    await refresh()
    setNewGroupName('')
  }

  const startRenameGroup = (group: BuildGroup) => {
    setRenamingGroupId(group.id)
    setRenamingGroupName(group.name)
  }

  const commitRenameGroup = async () => {
    if (!renamingGroupId) return
    const group = state.groups.find((item) => item.id === renamingGroupId)
    const name = renamingGroupName.trim()
    setRenamingGroupId(null)
    setRenamingGroupName('')
    if (!group || !name || name === group.name) return
    await api.setState({ groups: state.groups.map((item) => (item.id === group.id ? { ...item, name } : item)) })
    await refresh()
    pushToast('success', t("Группа переименована"))
  }

  const deleteGroup = async (group: BuildGroup) => {
    if (!confirm(t('Удалить группу «{name}»? Сборки останутся без группы.', { name: group.name }))) return
    await api.setState({
      groups: state.groups.filter((item) => item.id !== group.id),
      profiles: state.profiles.map((profile) =>
        profile.groupId === group.id ? { ...profile, groupId: undefined } : profile
      )
    })
    if (groupFilter === group.id) setGroupFilter('all')
    await refresh()
  }

  const setSort = async (sort: 'default' | 'name' | 'lastPlayed' | 'playtime') => {
    await api.setState({ settings: { ...state.settings, profileSort: sort } })
    await refresh()
  }

  const toggleFavorite = async (profile: Profile) => {
    await api.updateProfile(profile.id, { favorite: !profile.favorite })
    await refresh()
    pushToast('success', profile.favorite ? t('Убрано из избранного') : t('Добавлено в избранное'))
  }

  const createShortcut = async (profile: Profile) => {
    const target = await api.createProfileShortcut(profile.id)
    pushToast('success', t('Ярлык создан: {path}', { path: target }))
  }

  const removeShortcut = async (profile: Profile) => {
    await api.removeProfileShortcut(profile.id)
    pushToast('success', t('Ярлык удалён'))
  }

  const openCardMenu = (event: MouseEvent, profile: Profile) => {
    event.preventDefault()
    event.stopPropagation()
    const status = gameStatuses[profile.id]
    const anyPlaying = Object.values(gameStatuses).some((value) => value === 'running' || value === 'starting')
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        ...(status === 'running' || status === 'starting'
          ? [{ label: t('Остановить эту игру'), icon: <Square size={14} />, onClick: () => void api.stopProfile(profile.id) }]
          : []),
        ...(anyPlaying
          ? [{ label: t('Остановить все игры'), icon: <Square size={14} />, onClick: () => void api.stopGame() }]
          : []),
        { label: t("Открыть сборку"), icon: <ChevronRight size={14} />, onClick: () => void openProfile(profile.id) },
        {
          label: profile.favorite ? t('Убрать из избранного') : t('Добавить в избранное'),
          icon: <Star size={14} />,
          onClick: () => void toggleFavorite(profile)
        },
        { label: t("Переименовать"), icon: <Pencil size={14} />, onClick: () => setRenaming({ id: profile.id, value: profile.name }) },
        { label: t('Изменить иконку'), icon: <Smile size={14} />, onClick: () => { setEditing({ ...profile }); autoName.current = false; setCreating(false) } },
        { label: t("Изменить"), icon: <Settings size={14} />, onClick: () => { setEditing({ ...profile }); autoName.current = false; setCreating(false) } },
        { label: t('Сохранить как шаблон'), icon: <Bookmark size={14} />, onClick: () => openTemplates(profile.id) },
        { label: t('Создать ярлык в меню приложений'), icon: <Link2 size={14} />, onClick: () => void createShortcut(profile) },
        { label: t('Удалить ярлык сборки'), icon: <Unlink size={14} />, onClick: () => void removeShortcut(profile) },
        { label: t('Создать копию без миров'), icon: <Copy size={14} />, onClick: () => void clone(profile) },
        { label: t("Удалить сборку"), icon: <Trash2 size={14} />, tone: 'danger', onClick: () => void removeProfile(profile.id) }
      ]
    })
  }

  const moveToGroup = async (profileId: string, groupId: string | undefined) => {
    const profile = state.profiles.find((item) => item.id === profileId)
    if (!profile || (profile.groupId ?? '') === (groupId ?? '')) return
    await api.updateProfile(profileId, { groupId })
    await refresh()
    const label = groupId ? groupsById.get(groupId)?.name ?? t("группа") : t("Без группы")
    pushToast('success', `«${profile.name}» → ${label}`)
  }

  const onDragStart = (event: DragEvent, profile: Profile) => {
    event.dataTransfer.setData(DRAG_TYPE, profile.id)
    event.dataTransfer.setData('text/plain', profile.id)
    event.dataTransfer.effectAllowed = 'move'
    setDraggingId(profile.id)
  }

  const onDrop = (event: DragEvent, groupId: string | undefined, sectionId: string) => {
    event.preventDefault()
    const profileId = event.dataTransfer.getData(DRAG_TYPE) || event.dataTransfer.getData('text/plain')
    setDropTarget(null)
    setDraggingId(null)
    if (profileId) void moveToGroup(profileId, groupId)
    else void sectionId
  }

  const importDropped = async (profile: Profile, path: string) => {
    const supported = ['.jar', '.mrpack', '.zip', '.mcworld']
    if (!supported.some((extension) => path.toLowerCase().endsWith(extension))) {
      pushToast('error', `${t('Не удалось установить файл')}: ${t('Поддерживаются файлы .jar, .mrpack, .zip и .mcworld')}`)
      return
    }
    setBusy(true)
    try {
      await api.importDroppedFile(profile.id, path)
      await refresh()
      pushToast('success', /\.mrpack$/i.test(path) ? t('Сборка создана из модпака') : t('Файл установлен'))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const onCardDragOver = (event: DragEvent, profile: Profile) => {
    if (event.dataTransfer.files.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
    setFileDropTarget(profile.id)
  }

  const onCardDrop = (event: DragEvent, profile: Profile) => {
    if (event.dataTransfer.files.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    setFileDropTarget(null)
    const file = event.dataTransfer.files[0]
    const path = (file as File & { path?: string }).path
    if (!path) {
      pushToast('error', t('Не удалось установить файл'))
      return
    }
    void importDropped(profile, path)
  }

  const renderCard = (profile: Profile) => {
    const installed = isProfileInstalled(profile, state)
    const active = profile.id === state.selectedProfileId
    const group = profile.groupId ? groupsById.get(profile.groupId) : null
    const status = gameStatuses[profile.id] ?? 'idle'
    const isPlaying = status === 'running' || status === 'starting'
    const metrics = gameMetrics[profile.id]
    const memory = effectiveMemory(profile, state.settings)
    const isRenaming = renaming?.id === profile.id

    return (
      <motion.div
        key={profile.id}
        layout
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        draggable
        role="button"
        tabIndex={0}
        onClick={() => {
          if (isRenaming) return
          if (selectMode) toggleSelected(profile.id)
          else void openProfile(profile.id)
        }}
        onKeyDown={(event) => {
          if (isRenaming) return
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            if (selectMode) toggleSelected(profile.id)
            else void openProfile(profile.id)
          }
        }}
        onContextMenu={(event) => openCardMenu(event, profile)}
        onDragStartCapture={(event) => onDragStart(event, profile)}
        onDragEndCapture={() => { setDraggingId(null); setDropTarget(null) }}
        onDragOver={(event) => onCardDragOver(event, profile)}
        onDragLeave={(event) => {
          if (event.dataTransfer.files.length > 0 && !event.currentTarget.contains(event.relatedTarget as Node)) {
            setFileDropTarget(null)
          }
        }}
        onDrop={(event) => onCardDrop(event, profile)}
        className={`panel relative cursor-pointer overflow-hidden p-5 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/40 ${
          active ? 'border-mint-400/35 shadow-glow' : 'hover:border-white/15'
        } ${draggingId === profile.id ? 'opacity-40' : ''} ${fileDropTarget === profile.id ? 'border-mint-400 bg-mint-400/[0.06] ring-2 ring-mint-400/40' : ''} ${
          view === 'grid' ? 'flex flex-col' : 'flex items-center gap-5'
        }`}
      >
        <div className={`absolute inset-x-0 top-0 h-1 ${active ? 'bg-gradient-to-r from-mint-400 to-iris-500' : 'bg-white/5'}`} />

        {fileDropTarget === profile.id && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-2xl bg-ink-900/75 text-xs font-bold text-mint-300">
            <Upload size={16} /> {t('Перетащите файл на сборку')}
          </div>
        )}

        {selectMode && (
          <button
            type="button"
            aria-label={t('Выбрать сборки')}
            aria-pressed={selectedIds.has(profile.id)}
            onClick={(event) => { event.stopPropagation(); toggleSelected(profile.id) }}
            className={`absolute right-3 top-3 z-10 flex h-6 w-6 items-center justify-center rounded-md border transition ${
              selectedIds.has(profile.id)
                ? 'border-mint-400 bg-mint-400/20 text-mint-300'
                : 'border-white/15 bg-ink-900/80 text-slate-600 hover:border-white/30'
            }`}
          >
            {selectedIds.has(profile.id) ? <Check size={14} /> : <Square size={13} />}
          </button>
        )}

        {!selectMode && (
          <button
            type="button"
            aria-label={profile.favorite ? t('Убрать из избранного') : t('Добавить в избранное')}
            onClick={(event) => { event.stopPropagation(); void toggleFavorite(profile) }}
            className={`absolute right-3 top-3 z-10 rounded-lg p-1.5 transition ${
              profile.favorite ? 'text-amber-300 hover:text-amber-200' : 'text-slate-600 hover:text-amber-300'
            }`}
          >
            <Star size={15} fill={profile.favorite ? 'currentColor' : 'none'} />
          </button>
        )}

        <div className={`flex min-w-0 items-start gap-3 ${view === 'list' ? 'flex-1' : ''}`}>
          <div
            onClick={(event) => event.stopPropagation()}
            title={t("Перетащите, чтобы изменить группу")}
            className="-ml-1 mt-1 cursor-grab text-slate-600 transition hover:text-slate-300 active:cursor-grabbing"
          >
            <GripVertical size={16} />
          </div>
          <ProfileIcon profile={profile} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {isRenaming ? (
                <RenameField
                  value={renaming.value}
                  onCommit={(value) => { void rename(profile, value); setRenaming(null) }}
                  onCancel={() => setRenaming(null)}
                />
              ) : (
                <span
                  className="truncate font-bold text-white"
                  onDoubleClick={(event) => { event.stopPropagation(); setRenaming({ id: profile.id, value: profile.name }) }}
                  title={t("Двойной клик — переименовать")}
                >
                  {profile.name}
                </span>
              )}
              {active && <Badge tone="mint"><Check size={11} /> {t("Активная")}</Badge>}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Minecraft {profile.versionId}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge tone="iris">{profile.loader.toUpperCase()}</Badge>
              <Badge tone={installed ? 'mint' : 'slate'}>{installed ? t("Установлен") : t("Не установлен")}</Badge>
              {group && <Badge tone={groupTone(group.color)}>{group.name}</Badge>}
              {profile.modpack && <Badge tone="amber">{profile.modpack.name}</Badge>}
              {profileTags(profile).map((tag) => <Badge key={tag} tone="slate">#{tag}</Badge>)}
            </div>
            <div className="mt-2"><InstanceSignals profile={profile} /></div>
          </div>
        </div>

        <div className={`flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500 ${
          view === 'grid' ? 'mt-4 border-t border-white/[0.06] pt-4' : 'w-52 shrink-0'
        }`}>
          <span>{t('{count} мин в игре', { count: profile.playtimeMinutes })}</span>
          <span>{t('{memory} МБ RAM', { memory })} {profile.memory === undefined && <span className="text-slate-600">{t("(глобально)")}</span>}</span>
          {isPlaying && metrics && (
            <span className="inline-flex items-center gap-1 text-mint-300" title={t('PID {pid}', { pid: metrics.pid })}>
              <Activity size={11} />
              {t('{cpu}% · {memory} МБ', { cpu: metrics.cpuPercent, memory: metrics.memoryMb })}
            </span>
          )}
        </div>

        <div className={`flex flex-wrap gap-2 ${view === 'grid' ? 'mt-4' : 'shrink-0'}`}>
          <Button
            onClick={(event) => { event.stopPropagation(); void launch(profile) }}
            disabled={busy || installing === profile.id}
            variant={installed ? 'primary' : 'ghost'}
            className="flex-1"
          >
            {installing === profile.id ? <Spinner size={14} /> : isPlaying ? <Square size={14} fill="currentColor" /> : <Play size={14} />}
            {installing === profile.id ? t("Установка...") : isPlaying ? t("Остановить") : installed ? t("Играть") : t("Установить")}
          </Button>
          <button
            onClick={(event) => { event.stopPropagation(); void openProfile(profile.id) }}
            className="rounded-xl border border-white/[0.08] p-2.5 text-slate-400 transition hover:bg-mint-400/10 hover:text-mint-300"
            title={t("Открыть сборку")}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </motion.div>
    )
  }

  return (
    <div className="mx-auto max-w-[1180px]">
      <SectionHeader
        title={t("Мои сборки")}
        subtitle={t("Нажмите на сборку, чтобы открыть её. Перетаскивайте карточку между группами, правый клик открывает меню.")}
        action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> {t("Создать сборку")}</Button>}
      />

      {state.profiles.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: t("Все") },
              ...state.groups.map((group) => ({ id: group.id, label: group.name })),
              { id: 'ungrouped', label: t("Без группы") }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setGroupFilter(item.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  groupFilter === item.id
                    ? 'border-mint-400/40 bg-mint-400/10 text-mint-300'
                    : 'border-white/[0.07] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              onClick={() => setGroupsOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-white/20 hover:text-slate-200"
              title={t("Управление группами")}
            >
              <Users size={14} /> {t("Группы")}
            </button>
            <button
              onClick={() => setFavoritesOnly((current) => !current)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                favoritesOnly
                  ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                  : 'border-white/[0.07] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-200'
              }`}
              title={t('Избранное')}
            >
              <Star size={14} /> {t('Избранное')}
            </button>
            <Select
              className="w-36"
              value={state.settings.profileSort ?? 'default'}
              onChange={(value) => void setSort(value as 'default' | 'name' | 'lastPlayed' | 'playtime')}
              options={[
                { value: 'default', label: t('По умолчанию') },
                { value: 'name', label: t('По имени') },
                { value: 'lastPlayed', label: t('Недавно играли') },
                { value: 'playtime', label: t('По времени игры') }
              ]}
            />
            <button
              onClick={() => setCompareOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-mint-400/25 bg-mint-400/[0.06] px-3 py-1.5 text-xs font-semibold text-mint-300 transition hover:border-mint-400/50 hover:text-mint-200"
              title={t('Сравнение сборок')}
            >
              <GitCompare size={14} /> {t('Сравнить')}
            </button>
            <button
              onClick={() => openTemplates()}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-white/20 hover:text-slate-200"
              title={t('Шаблоны сборок')}
            >
              <Bookmark size={14} /> {t('Шаблоны')}
            </button>
            <button
              onClick={() => {
                setSelectMode((current) => !current)
                setSelectedIds(new Set())
              }}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                selectMode
                  ? 'border-mint-400/40 bg-mint-400/10 text-mint-300'
                  : 'border-white/[0.07] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-200'
              }`}
            >
              <Check size={14} /> {t("Выбрать сборки")}
            </button>
            <button
              onClick={() => void importProfiles()}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-white/20 hover:text-slate-200"
            >
              <Download size={14} /> {t("Импорт сборок")}
            </button>
            <button
              onClick={() => void detectImports()}
              disabled={busy || importScanning}
              className="flex items-center gap-1.5 rounded-xl border border-mint-400/25 bg-mint-400/[0.06] px-3 py-1.5 text-xs font-semibold text-mint-300 transition hover:border-mint-400/50 hover:text-mint-200 disabled:opacity-40"
            >
              <Download size={14} /> {t('Импорт')}
            </button>
            <button
              onClick={() => void backupAll()}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-white/20 hover:text-slate-200"
            >
              <FolderOpen size={14} /> {t("Создать бэкапы всех миров")}
            </button>
          </div>

          <div className="relative ml-auto w-full max-w-[230px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              className="input py-2 pl-10 text-xs"
              placeholder={t("Поиск сборки")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="flex rounded-xl border border-white/[0.07] bg-white/[0.03] p-1">
            <button
              onClick={() => void setViewMode('grid')}
              className={`rounded-lg p-2 transition ${view === 'grid' ? 'bg-mint-400/10 text-mint-300' : 'text-slate-500 hover:text-slate-200'}`}
              title={t("Сетка")}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              onClick={() => void setViewMode('list')}
              className={`rounded-lg p-2 transition ${view === 'list' ? 'bg-mint-400/10 text-mint-300' : 'text-slate-500 hover:text-slate-200'}`}
              title={t("Список")}
            >
              <List size={16} />
            </button>
          </div>
        </div>
      )}

      {selectMode && state.profiles.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-mint-400/25 bg-mint-400/[0.06] p-3">
          <span className="mr-auto text-xs font-semibold text-mint-200">{t('Выбрано: {count}', { count: selectedIds.size })}</span>
          <button
            onClick={() => setSelectedIds(new Set(visibleProfiles.map((profile) => profile.id)))}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-mint-400/40 hover:text-mint-300"
          >
            {t("Выбрать все")}
          </button>
          <button
            onClick={() => void exportSelected()}
            disabled={busy || selectedIds.size === 0}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-mint-400/40 hover:text-mint-300 disabled:opacity-40"
          >
            {t("Экспорт сборок")}
          </button>
          <button
            onClick={() => void bulkInstall()}
            disabled={busy || selectedIds.size === 0}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-mint-400/40 hover:text-mint-300 disabled:opacity-40"
          >
            {t("Установить выбранные")}
          </button>
          <button
            onClick={() => void bulkDelete()}
            disabled={busy || selectedIds.size === 0}
            className="rounded-lg border border-rose-400/25 px-3 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:border-rose-400/50 disabled:opacity-40"
          >
            {t("Удалить выбранные")}
          </button>
          <button
            onClick={() => { setSelectMode(false); setSelectedIds(new Set()) }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:text-slate-300"
          >
            {t("Снять выделение")}
          </button>
        </div>
      )}

      <InstallProgress />

      {state.profiles.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<Boxes size={22} />}
            title={t("Пока нет сборок")}
            description={t("Создайте первую сборку, чтобы установить Minecraft и моды.")}
            action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> {t("Создать сборку")}</Button>}
          />
        </div>
      ) : visibleProfiles.length === 0 && groupFilter === 'all' && !query ? (
        <div className="mt-4">
          <EmptyState icon={<Boxes size={22} />} title={t("Сборок пока нет")} description={t("Создайте сборку или переместите сюда существующую.")} />
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          {sections.map((section) => (
            <div
              key={section.id}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                setDropTarget(section.id)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget(null)
              }}
              onDrop={(event) => onDrop(event, section.groupId, section.id)}
              className={`rounded-2xl border p-3 transition ${
                dropTarget === section.id
                  ? 'border-mint-400/50 bg-mint-400/[0.05]'
                  : 'border-transparent'
              }`}
            >
              {groupFilter === 'all' && (
                <h3 className="mb-3 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
                  {section.label}
                  <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-600">{section.items.length}</span>
                </h3>
              )}
              {section.items.length ? (
                <div className={view === 'grid' ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}>
                  {section.items.map(renderCard)}
                </div>
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-4 py-7 text-[11px] text-slate-600">
                  {t("Пусто · перетащите сюда сборку")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={creating ? t("Новая сборка") : t("Редактирование сборки")}>
        {editing && (
          <div className="space-y-5">
            <ProfileFields
              profile={editing}
              onChange={changeEditing}
              versions={versions}
              groups={state.groups}
              settingsMemory={state.settings.memory}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setEditing(null)}>{t("Отмена")}</Button>
              <Button variant="primary" onClick={() => void save()} disabled={busy || !editing.name.trim()}>
                {busy ? <Spinner size={14} /> : null} {t('Сохранить')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={groupsOpen}
        onClose={() => {
          setGroupsOpen(false)
          setRenamingGroupId(null)
          setRenamingGroupName('')
        }}
        title={t("Группы сборок")}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {state.groups.map((group) => (
              <div key={group.id} className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-mint-400/10 text-mint-400"><Users size={15} /></div>
                {renamingGroupId === group.id ? (
                  <input
                    autoFocus
                    value={renamingGroupName}
                    onChange={(event) => setRenamingGroupName(event.target.value)}
                    onBlur={() => void commitRenameGroup()}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void commitRenameGroup()
                      if (event.key === 'Escape') {
                        setRenamingGroupId(null)
                        setRenamingGroupName('')
                      }
                    }}
                    className="input min-w-0 flex-1 py-2 text-sm"
                  />
                ) : (
                  <div className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-200">{group.name}</div>
                )}
                <button
                  onClick={() => startRenameGroup(group)}
                  className="rounded-lg border border-white/[0.08] p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                  title={t("Переименовать")}
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => void deleteGroup(group)}
                  className="rounded-lg border border-white/[0.08] p-2 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-400"
                  title={t("Удалить")}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {!state.groups.length && <p className="py-6 text-center text-xs text-slate-600">{t("Групп пока нет. Создайте первую ниже.")}</p>}
          </div>
          <div className="flex gap-2 border-t border-white/[0.06] pt-4">
            <input
              className="input"
              placeholder={t("Название новой группы")}
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') void addGroup() }}
            />
            <Button variant="primary" onClick={() => void addGroup()} disabled={!newGroupName.trim()}>
              <Plus size={15} /> {t("Добавить")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        title={t('Шаблоны сборок')}
        width="max-w-2xl"
      >
        <div className="space-y-5">
          <p className="text-[11px] text-slate-500">
            {t('Шаблон хранит версию, загрузчик, память, Java, переменные и заметки. Миры, моды и паки не копируются.')}
          </p>
          <div className="space-y-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="text-xs font-bold text-white">{t('Сохранить шаблон из сборки')}</div>
            <div className="flex flex-wrap gap-2">
              <Select
                className="min-w-[220px] flex-1"
                value={templateSource}
                onChange={setTemplateSource}
                options={state.profiles.map((profile) => ({ value: profile.id, label: profile.name }))}
              />
              <input
                className="input min-w-[180px] flex-1"
                placeholder={t('Название шаблона')}
                value={templateName}
                onChange={(event) => setTemplateName(event.target.value)}
              />
              <Button variant="primary" onClick={() => void saveAsTemplate()} disabled={busy || !templateSource || !templateName.trim()}>
                <Bookmark size={14} /> {t('Сохранить шаблон')}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            {state.templates.length ? state.templates.map((template) => (
              <div key={template.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-100">{template.name}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    Minecraft {template.versionId} · {template.loader.toUpperCase()}
                    {template.memory ? ` · ${template.memory} МБ` : ''}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="primary" onClick={() => void applyTemplate(template.id)} disabled={busy}>
                    {t('Создать сборку')}
                  </Button>
                  <Button onClick={() => void removeTemplate(template.id)} disabled={busy}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            )) : (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-slate-500">
                {t('Шаблонов пока нет.')}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t('Импорт из других лаунчеров')}
        width="max-w-2xl"
      >
        {importScanning ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Spinner size={16} /> {t('Поиск сборок...')}
          </div>
        ) : importCandidates.length ? (
          <div className="space-y-3">
            {importCandidates.map((candidate) => (
              <motion.div
                key={candidate.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="panel flex flex-wrap items-center gap-3 p-4"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-iris-500/15 text-iris-400">
                  <Download size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold text-white">{candidate.name}</span>
                    <Badge tone={importSourceTone(candidate.source)}>{importSourceLabel(candidate.source)}</Badge>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Minecraft {candidate.versionId} · {candidate.loader.toUpperCase()}
                    {candidate.loaderVersionId ? ` · ${candidate.loaderVersionId}` : ''}
                    {candidate.details ? ` · ${candidate.details}` : ''}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-slate-600" title={candidate.path}>{candidate.path}</div>
                </div>
                <Button
                  variant="primary"
                  onClick={() => void importCandidate(candidate)}
                  disabled={busy || importingId !== null}
                >
                  {importingId === candidate.id ? <Spinner size={14} /> : <Download size={14} />}
                  {t('Импортировать')}
                </Button>
              </motion.div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Boxes size={22} />}
            title={t('Сборки не найдены')}
            description={t('Проверьте каталоги MultiMC, Prism Launcher и официального лаунчера или выберите архив CurseForge.')}
          />
        )}
        <div className="mt-5 flex justify-end">
          <Button onClick={() => setImportOpen(false)}>{t('Закрыть')}</Button>
        </div>
      </Modal>

      <ContextMenu menu={menu} onClose={() => setMenu(null)} />
      <InstanceCompare
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        initialIds={state.profiles.slice(0, 2).map((profile) => profile.id)}
      />

      <div className="mt-5 flex items-center justify-between text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5"><Wrench size={12} /> {t("Моды хранятся внутри каждой сборки · правый клик по карточке — меню")}</span>
        <span>{t('{profiles} сборок · {groups} групп', { profiles: state.profiles.length, groups: state.groups.length })}</span>
      </div>
    </div>
  )
}
