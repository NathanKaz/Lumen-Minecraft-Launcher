import { msg } from './i18n'
import { createAutoBackup } from './backups'
import { emitLog, emitToast } from './events'
import { isProfileRunning } from './launch'
import { listMods, setModsEnabled, supportsLoader } from './mods'
import { getState, updateProfile } from './store'
import { installProfile } from './versions'
import { listWorlds } from './worlds'
import type { AppState, LoaderType, MigrationModInfo, MigrationPreview } from '@shared/types'

/** Read-only report: which enabled mods would survive the target loader. */
export async function previewMigration(
  profileId: string,
  loader: LoaderType,
  versionId: string
): Promise<MigrationPreview> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const [mods, worlds] = await Promise.all([listMods(profileId), listWorlds(profileId)])
  const entries: MigrationModInfo[] = mods.map((mod) => {
    const detected = mod.loaders ?? (mod.loader !== 'unknown' ? [mod.loader] : [])
    return {
      fileName: mod.fileName,
      name: mod.name,
      loaders: detected,
      enabled: mod.enabled,
      compatible: supportsLoader(detected, loader)
    }
  })
  const incompatibleCount = entries.filter((entry) => entry.enabled && !entry.compatible).length
  return {
    profileId,
    fromLoader: profile.loader,
    toLoader: loader,
    fromVersion: profile.versionId,
    toVersion: versionId,
    mods: entries,
    incompatibleCount,
    worldCount: worlds.length,
    summary: msg('Несовместимых включённых модов: {count}. Миров: {worlds}.', {
      count: incompatibleCount,
      worlds: worlds.length
    })
  }
}

/**
 * Backs up worlds, disables mods that cannot run on the target loader and
 * reinstalls the instance with the new loader/version. Rolls metadata back if
 * the installation fails.
 */
export async function applyMigration(
  profileId: string,
  loader: LoaderType,
  versionId: string
): Promise<AppState> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  if (isProfileRunning(profileId)) throw new Error(msg('Сначала остановите эту сборку, чтобы сменить загрузчик'))

  const preview = await previewMigration(profileId, loader, versionId)
  emitLog('info', msg('Миграция {from} → {to} для сборки {name}', {
    from: preview.fromLoader.toUpperCase(),
    to: preview.toLoader.toUpperCase(),
    name: profile.name
  }))
  const backup = await createAutoBackup(profileId, msg('Бэкап перед миграцией загрузчика'))
  if (backup) emitLog('info', msg('Создана резервная копия миров: {name}', { name: backup.name }))

  const disabled = preview.mods
    .filter((entry) => entry.enabled && !entry.compatible)
    .map((entry) => entry.fileName)
  if (disabled.length) {
    await setModsEnabled(profileId, disabled, false)
    emitLog('warn', msg('Отключено несовместимых модов: {count}', { count: disabled.length }))
  }

  const previous = {
    loader: profile.loader,
    versionId: profile.versionId,
    loaderVersionId: profile.loaderVersionId
  }
  updateProfile(profileId, { loader, versionId, loaderVersionId: undefined })
  try {
    await installProfile(profileId, undefined, true)
  } catch (error) {
    updateProfile(profileId, previous)
    if (disabled.length) await setModsEnabled(profileId, disabled, true).catch(() => undefined)
    throw error
  }

  emitToast('success', msg('Сборка переведена на {loader} {version}', {
    loader: loader.toUpperCase(),
    version: versionId
  }))
  return getState()
}
