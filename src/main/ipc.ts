import path from 'node:path'
import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { msg } from './core/i18n'
import fs from 'fs-extra'
import { IPC } from '@shared/ipc'
import type { AppState, LoaderType, LogPayload, Profile } from '@shared/types'
import { dirs, instanceDir, modsDir, savesDir, screenshotsDir } from './core/paths'
import {
  addAccount,
  createProfile,
  deleteAccount,
  deleteProfile,
  deleteTemplate,
  applyTemplate,
  getState,
  renameAccount,
  saveTemplate,
  selectAccount,
  setAccountName,
  setState,
  updateProfile
} from './core/store'
import { emitToast, emitLog, getLogs, clearLogs, uid } from './core/events'
import { cancelTask, clearFinishedTasks, listTasks, pauseTask, resumeTask, runTaskAndWait } from './core/tasks'
import { getVersionList, installProfile } from './core/versions'
import { getGameMetrics, getGameStatuses, getStatus, isProfileRunning, launchGame, stopGame } from './core/launch'
import { exportLauncherSettings, importLauncherSettings } from './core/settingsTransfer'
import {
  analyzeMods,
  copyModFile,
  deleteMod,
  exportModList,
  importModList,
  listMods,
  setModsEnabled,
  toggleMod
} from './core/mods'
import { getProjectDetails, getProjectVersions, installMod } from './core/modrinth'
import { searchMods, searchModpacks, searchWorlds } from './core/catalogSearch'
import {
  copyWorld,
  deleteWorld,
  exportWorld,
  importWorldFile,
  installWorld,
  listAllWorlds,
  listWorlds,
  renameWorld
} from './core/worlds'
import {
  installModpackFromFile,
  installModpackFromModrinth,
  installModpackFromPath,
  installModpackFromUrl
} from './core/modpacks'
import { deletionSummary, deleteScreenshot, listScreenshots } from './core/screenshots'
import { detectJava, getJavaInfo } from './core/java'
import { ensureJava } from './core/javaInstall'
import { deleteSkin, importSkin, listSkins, selectSkin, setSkinModel } from './core/skins'
import {
  checkUpdates,
  downloadUpdate,
  getLauncherInfo,
  installUpdate,
  openExternal
} from './core/updates'
import { offlineUuid } from '@shared/uuid'
import { checkCompatibility } from './core/compatibility'
import { applyMigration, previewMigration } from './core/migration'
import { repairProfile, verifyProfile } from './core/verify'
import { backupAllProfiles, createBackup, deleteBackup, listBackups, restoreBackup } from './core/backups'
import { cloneProfile, exportProfiles, importProfiles } from './core/profileTransfer'
import { clearProfileIcon, getProfileIcon, importProfileIcon } from './core/profileIcons'
import { deletePack, deletePacks, installPack, listPacks, reorderPacks, setPacksEnabled, togglePack } from './core/packs'
import {
  addGlobalPack,
  deleteGlobalPack,
  listGlobalPacks,
  setGlobalPackExclusions,
  syncGlobalPacks,
  toggleGlobalPack
} from './core/globalPacks'
import { checkPackUpdates, updateAllPacks, updatePack } from './core/packUpdates'
import { checkModUpdates, updateAllMods, updateMod } from './core/modUpdates'
import { installCatalogProject } from './core/catalog'
import { searchCatalog } from './core/catalogSearch'
import { getCurseforgeProjectDetails, getCurseforgeVersions, installCurseforgeProject, isCurseforgeId } from './core/curseforge'
import { analyzeCrash, getLogFiles, listCrashReports, readLogFile } from './core/diagnostics'
import { importDroppedFile } from './core/fileDrop'
import { detectImportSources, importLauncherProfile } from './core/importLaunchers'
import { forgetMicrosoftToken, loginMicrosoft, logoutMicrosoft, refreshMicrosoft } from './core/msa'
import { createProfileShortcut, refreshProfileShortcut, removeProfileShortcut } from './core/shortcuts'

function handle(channel: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      return await fn(...args)
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      if (err.name === 'AbortError' || err.message === 'TASK_ABORTED') {
        emitLog('info', msg('Задача отменена'))
        throw err
      }
      const message = err.message
      emitLog('error', message)
      emitToast('error', message)
      throw error
    }
  })
}

export function registerIpc(): void {
  handle(IPC.getState, (): AppState => getState())
  handle(IPC.setState, (patch: Partial<AppState>) => setState(patch))
  handle(IPC.setAccount, (name: string) => setAccountName(name))
  handle(IPC.addAccount, (name: string) => addAccount(name))
  handle(IPC.loginMicrosoft, () => loginMicrosoft())
  handle(IPC.refreshMicrosoft, (id: string) => refreshMicrosoft(id))
  handle(IPC.logoutMicrosoft, (id: string) => logoutMicrosoft(id))
  handle(IPC.selectAccount, (id: string) => selectAccount(id))
  handle(IPC.renameAccount, (id: string, name: string) => renameAccount(id, name))
  handle(IPC.deleteAccount, (id: string) => {
    const next = deleteAccount(id)
    forgetMicrosoftToken(id)
    return next
  })
  handle(IPC.confirmDeleteAccount, (id: string) => {
    const state = getState()
    const account = state.accounts.find((entry) => entry.id === id)
    if (!account || state.accounts.length <= 1) return false
    const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
    return dialog.showMessageBox(parent, {
      type: 'warning',
      title: msg('Удалить профиль «{name}»?', { name: account.name }),
      message: msg('Профиль игрока будет удалён из лаунчера.'),
      detail: msg('Сборки профиля останутся на диске, но станут недоступны из лаунчера.'),
      buttons: [msg("Удалить"), msg("Отмена")],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    }).then((result) => result.response === 0)
  })
  handle(IPC.createProfile, (profile: Profile) => createProfile(profile))
  handle(IPC.updateProfile, (id: string, patch: Partial<Profile>) => {
    const next = updateProfile(id, patch)
    if ('name' in patch || 'icon' in patch || 'iconFile' in patch) void refreshProfileShortcut(id)
    return next
  })
  handle(IPC.saveTemplate, (profileId: string, name: string) => saveTemplate(profileId, name))
  handle(IPC.deleteTemplate, (templateId: string) => deleteTemplate(templateId))
  handle(IPC.applyTemplate, (templateId: string) => applyTemplate(templateId))
  handle(IPC.cloneProfile, (profileId: string) => cloneProfile(profileId))
  handle(IPC.importProfileIcon, (profileId: string) => importProfileIcon(profileId))
  handle(IPC.clearProfileIcon, (profileId: string) => clearProfileIcon(profileId))
  handle(IPC.getProfileIcon, (profileId: string) => getProfileIcon(profileId))

  // Confirmation happens here so the native dialog shows exactly what will be deleted.
  handle(IPC.confirmDeleteProfile, async (id: string): Promise<boolean> => {
    if (isProfileRunning(id)) throw new Error(msg('Сначала остановите эту сборку, чтобы удалить её файлы'))
    const summary = await deletionSummary(id)
    const detail = [
      msg("Безвозвратно удалятся:"),
      msg("• миры (saves)"),
      msg("• моды (mods)"),
      msg("• скриншоты (screenshots)"),
      msg("• конфиги, ресурс- и шейдерпаки, options.txt"),
      msg("• журналы и отчёты об ошибках"),
      msg("• запись о сборке в лаунчере"),
      '',
      msg('Папка сборки: {path}', { path: summary.path }),
      summary.directories.length ? msg('Обнаружено на диске: {paths}', { paths: summary.directories.join(', ') }) : ''
    ].filter(Boolean).join('\n')
    const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
    const result = await dialog.showMessageBox(parent, {
      type: 'warning',
      title: msg('Удалить сборку «{name}»?', { name: summary.name }),
      message: msg('Сборка «{name}» будет удалена из лаунчера вместе со всей папкой игры.', { name: summary.name }),
      detail,
      buttons: [msg("Удалить"), msg("Отмена")],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    })
    return result.response === 0
  })

  handle(IPC.deleteProfile, async (id: string) => {
    const profile = getState().profiles.find((entry) => entry.id === id)
    const result = deleteProfile(id)
    if (profile) {
      await fs.remove(instanceDir(id))
      emitLog('info', msg('Удалена сборка «{name}»: {path}', { name: profile.name, path: instanceDir(id) }))
      emitToast('info', msg('Сборка «{name}» и её файлы удалены', { name: profile.name }))
    }
    return result
  })

  handle(IPC.getVersions, () => getVersionList())
  handle(IPC.installProfile, (id: string) => {
    const profile = getState().profiles.find((entry) => entry.id === id)
    return runTaskAndWait({
      label: msg('Установка {name}', { name: profile?.name ?? id }),
      phase: 'version',
      run: ({ signal, taskId }) => installProfile(id, undefined, false, { signal, taskId })
    })
  })
  handle(IPC.launch, (id: string) => launchGame(id))
  handle(IPC.launchIntoWorld, (id: string, world: string) => launchGame(id, { world }))
  handle(IPC.createProfileShortcut, (profileId: string) => createProfileShortcut(profileId))
  handle(IPC.removeProfileShortcut, (profileId: string) => removeProfileShortcut(profileId))
  handle(IPC.stopGame, () => stopGame())
  handle(IPC.stopProfile, (id: string) => stopGame(id))
  handle(IPC.getGameStatus, () => getStatus())
  handle(IPC.getGameStatuses, () => getGameStatuses())
  handle(IPC.getGameMetrics, () => getGameMetrics())
  handle(IPC.listMods, (id: string) => listMods(id))
  handle(IPC.toggleMod, (id: string, fileName: string) => toggleMod(id, fileName))
  handle(IPC.deleteMod, (id: string, fileName: string) => deleteMod(id, fileName))
  handle(IPC.installModFile, (id: string, source: string) => copyModFile(id, source))
  handle(IPC.searchMods, (
    query: string,
    gameVersion?: string,
    loader?: string,
    offset?: number,
    categories?: string[],
    source?: Parameters<typeof searchMods>[5]
  ) => searchMods(query, gameVersion, loader, offset, categories, source))
  handle(IPC.installMod, (id: string, projectId: string, versionId?: string) =>
    runTaskAndWait({
      label: msg('Установка мода'),
      phase: 'mod',
      run: ({ signal, taskId }) => isCurseforgeId(projectId)
        ? installCurseforgeProject(id, 'mod', projectId, { signal, taskId }, versionId)
        : installMod(id, projectId, versionId, { signal, taskId })
    })
  )
  handle(IPC.searchModpacks, (
    query: string,
    offset?: number,
    sort?: Parameters<typeof searchModpacks>[2],
    source?: Parameters<typeof searchModpacks>[3]
  ) => searchModpacks(query, offset, sort, source))
  handle(IPC.searchWorlds, (query: string, offset?: number, source?: Parameters<typeof searchWorlds>[2]) =>
    searchWorlds(query, offset, source))
  handle(IPC.installWorld, (profileId: string, projectId: string, gameVersion?: string) =>
    runTaskAndWait({
      label: msg('Установка мира'),
      phase: 'world',
      run: ({ signal, taskId }) => isCurseforgeId(projectId)
        ? installCurseforgeProject(profileId, 'world', projectId, { signal, taskId })
        : installWorld(profileId, projectId, { signal, taskId })
    })
  )
  handle(IPC.getProjectDetails, (projectId: string) => isCurseforgeId(projectId)
    ? getCurseforgeProjectDetails(projectId)
    : getProjectDetails(projectId))
  handle(IPC.getProjectVersions, (projectId: string) => isCurseforgeId(projectId)
    ? getCurseforgeVersions(projectId)
    : getProjectVersions(projectId))
  handle(IPC.installModpack, () =>
    runTaskAndWait({
      label: msg('Установка модпака'),
      phase: 'modpack',
      run: ({ signal, taskId }) => installModpackFromFile({ signal, taskId })
    })
  )
  handle(IPC.installModpackFilePath, (filePath: string) =>
    runTaskAndWait({
      label: msg('Установка модпака'),
      phase: 'modpack',
      run: ({ signal, taskId }) => installModpackFromPath(filePath, { signal, taskId })
    })
  )
  handle(IPC.installModpackFromModrinth, (projectId: string) =>
    runTaskAndWait({
      label: msg('Установка модпака'),
      phase: 'modpack',
      run: ({ signal, taskId }) => isCurseforgeId(projectId)
        ? installCurseforgeProject('', 'modpack', projectId, { signal, taskId })
        : installModpackFromModrinth(projectId, { signal, taskId })
    })
  )
  handle(IPC.installModpackFromUrl, (url: string) =>
    runTaskAndWait({
      label: msg('Установка модпака по ссылке'),
      phase: 'modpack',
      run: ({ signal, taskId }) => installModpackFromUrl(url, { signal, taskId })
    })
  )
  handle(IPC.listScreenshots, (profileId?: string) => listScreenshots(profileId))
  handle(IPC.deleteScreenshot, (profileId: string, fileName: string) => deleteScreenshot(profileId, fileName))
  handle(IPC.getJavaInfo, () => getJavaInfo())
  handle(IPC.detectJava, () => detectJava())
  handle(IPC.ensureJava, (major?: number, profileId?: string, explicit?: boolean) =>
    runTaskAndWait({
      label: msg('Установка Java {version}', { version: major ?? '' }).trim(),
      phase: 'java',
      run: ({ signal, taskId }) => ensureJava(major, profileId, explicit, { signal, taskId })
    })
  )
  handle(IPC.getLogs, (): LogPayload[] => getLogs())
  handle(IPC.clearLogs, () => clearLogs())

  // Skins
  handle(IPC.listSkins, () => listSkins())
  handle(IPC.importSkin, () => importSkin())
  handle(IPC.deleteSkin, (id: string) => deleteSkin(id))
  handle(IPC.selectSkin, (id: string | null) => selectSkin(id))
  handle(IPC.setSkinModel, (id: string, model: 'wide' | 'slim') => setSkinModel(id, model))

  // Updates & verification
  handle(IPC.checkUpdates, () => checkUpdates())
  handle(IPC.downloadUpdate, () => downloadUpdate())
  handle(IPC.installUpdate, (download: Parameters<typeof installUpdate>[0]) => installUpdate(download))
  handle(IPC.getLauncherInfo, () => getLauncherInfo())
  handle(IPC.exportSettings, () => exportLauncherSettings())
  handle(IPC.importSettings, () => importLauncherSettings())
  handle(IPC.openExternal, (url: string) => openExternal(url))
  handle(IPC.offlineUuid, (name: string) => offlineUuid(name.trim().slice(0, 16) || 'Steve'))
  handle(IPC.verifyProfile, (id: string, repair?: boolean) =>
    runTaskAndWait({
      label: repair ? msg('Восстановление файлов') : msg('Проверка файлов'),
      phase: 'version',
      run: ({ signal, taskId }) => verifyProfile(id, repair, { signal, taskId })
    })
  )
  handle(IPC.repairProfile, (id: string) =>
    runTaskAndWait({
      label: msg('Восстановление файлов'),
      phase: 'version',
      run: ({ signal, taskId }) => repairProfile(id, { signal, taskId })
    })
  )

  // Backups
  handle(IPC.listBackups, (profileId: string) => listBackups(profileId))
  handle(IPC.createBackup, (profileId: string) => createBackup(profileId))
  handle(IPC.restoreBackup, (profileId: string, fileName: string) => restoreBackup(profileId, fileName))
  handle(IPC.deleteBackup, (profileId: string, fileName: string) => deleteBackup(profileId, fileName))
  handle(IPC.backupAllProfiles, () => backupAllProfiles())

  // Instance transfer
  handle(IPC.exportProfiles, (profileIds: string[]) => exportProfiles(profileIds))
  handle(IPC.importProfiles, () => importProfiles())

  // Resource/shader packs
  handle(IPC.listPacks, async (profileId: string, kind: 'resource' | 'shader') => {
    if (kind === 'resource') await syncGlobalPacks(profileId)
    return listPacks(profileId, kind)
  })
  handle(IPC.installPack, (profileId: string, kind: 'resource' | 'shader') => installPack(profileId, kind))
  handle(IPC.togglePack, (profileId: string, kind: 'resource' | 'shader', fileName: string, enabled: boolean) =>
    togglePack(profileId, kind, fileName, enabled)
  )
  handle(IPC.deletePack, (profileId: string, kind: 'resource' | 'shader', fileName: string) =>
    deletePack(profileId, kind, fileName)
  )
  handle(IPC.setPacksEnabled, (profileId: string, kind: 'resource' | 'shader', fileNames: string[], enabled: boolean) =>
    setPacksEnabled(profileId, kind, fileNames, enabled)
  )
  handle(IPC.deletePacks, (profileId: string, kind: 'resource' | 'shader', fileNames: string[]) =>
    deletePacks(profileId, kind, fileNames)
  )
  handle(IPC.reorderPacks, (profileId: string, kind: 'resource' | 'shader', fileNames: string[]) =>
    reorderPacks(profileId, kind, fileNames)
  )
  handle(IPC.checkPackUpdates, (profileId: string, kind: 'resource' | 'shader') => checkPackUpdates(profileId, kind))
  handle(IPC.updatePack, (profileId: string, kind: 'resource' | 'shader', fileName: string, versionId?: string) =>
    runTaskAndWait({
      label: msg('Обновление пака'),
      phase: 'mod',
      run: ({ signal, taskId }) => updatePack(profileId, kind, fileName, versionId)
    })
  )
  handle(IPC.updateAllPacks, (profileId: string, kind: 'resource' | 'shader') =>
    runTaskAndWait({
      label: msg('Обновление всех паков'),
      phase: 'mod',
      run: () => updateAllPacks(profileId, kind)
    })
  )

  // Global resource packs (applied to every instance unless excluded)
  handle(IPC.listGlobalPacks, () => listGlobalPacks())
  handle(IPC.addGlobalPack, () => addGlobalPack())
  handle(IPC.toggleGlobalPack, (fileName: string, enabled: boolean) => toggleGlobalPack(fileName, enabled))
  handle(IPC.deleteGlobalPack, (fileName: string) => deleteGlobalPack(fileName))
  handle(IPC.setGlobalPackExclusions, (fileName: string, profileIds: string[]) =>
    setGlobalPackExclusions(fileName, profileIds)
  )

  // Mod updates
  handle(IPC.checkModUpdates, (profileId: string) => checkModUpdates(profileId))
  handle(IPC.updateMod, (profileId: string, fileName: string, versionId: string) =>
    runTaskAndWait({
      label: msg('Обновление мода'),
      phase: 'mod',
      run: ({ signal, taskId }) => updateMod(profileId, fileName, versionId, { signal, taskId })
    })
  )
  handle(IPC.updateAllMods, (profileId: string) =>
    runTaskAndWait({
      label: msg('Обновление модов'),
      phase: 'mod',
      run: ({ signal, taskId }) => updateAllMods(profileId, { signal, taskId })
    })
  )
  handle(IPC.setModsEnabled, (profileId: string, fileNames: string[], enabled: boolean) =>
    setModsEnabled(profileId, fileNames, enabled))
  handle(IPC.exportModList, (profileId: string) => exportModList(profileId))
  handle(IPC.importModList, (profileId: string) => importModList(profileId))
  handle(IPC.analyzeMods, (profileId: string) => analyzeMods(profileId))
  handle(IPC.checkCompatibility, (profileId: string) => checkCompatibility(profileId))
  handle(IPC.previewMigration, (profileId: string, loader: LoaderType, versionId: string) =>
    previewMigration(profileId, loader, versionId)
  )
  handle(IPC.applyMigration, (profileId: string, loader: LoaderType, versionId: string) =>
    runTaskAndWait({
      label: msg('Смена загрузчика'),
      phase: 'version',
      run: () => applyMigration(profileId, loader, versionId)
    })
  )

  // Local worlds
  handle(IPC.listWorlds, (profileId: string) => listWorlds(profileId))
  handle(IPC.listAllWorlds, () => listAllWorlds())
  handle(IPC.importWorldFile, (profileId: string) => importWorldFile(profileId))
  handle(IPC.exportWorld, (profileId: string, dirName: string) => exportWorld(profileId, dirName))
  handle(IPC.copyWorld, (profileId: string, dirName: string, targetProfileId: string) =>
    copyWorld(profileId, dirName, targetProfileId))
  handle(IPC.renameWorld, (profileId: string, dirName: string, name: string) => renameWorld(profileId, dirName, name))
  handle(IPC.deleteWorld, (profileId: string, dirName: string) => deleteWorld(profileId, dirName))

  // Combined Modrinth + CurseForge catalogs
  handle(IPC.searchCatalog, (query: Parameters<typeof searchCatalog>[0]) => searchCatalog(query))
  handle(IPC.installCatalogProject, (profileId: string, kind: Parameters<typeof installCatalogProject>[1], projectId: string, versionId?: string) =>
    runTaskAndWait({
      label: msg('Установка {name}', { name: kind }),
      phase: kind === 'modpack' ? 'modpack' : 'mod',
      run: ({ signal, taskId }) => installCatalogProject(profileId, kind, projectId, { signal, taskId }, versionId)
    })
  )

  // Logs and crash reports
  handle(IPC.getLogFiles, (profileId?: string) => getLogFiles(profileId))
  handle(IPC.readLogFile, (profileId: string | undefined, name: string) => readLogFile(profileId, name))
  handle(IPC.listCrashReports, (profileId?: string) => listCrashReports(profileId))
  handle(IPC.analyzeCrash, (profileId: string) => analyzeCrash(profileId))
  handle(IPC.importDroppedFile, (profileId: string, filePath: string) => importDroppedFile(profileId, filePath))

  // Import from other launchers
  handle(IPC.detectImportSources, () => detectImportSources())
  handle(IPC.importLauncherProfile, (candidate: Parameters<typeof importLauncherProfile>[0]) =>
    importLauncherProfile(candidate))

  handle(IPC.listTasks, () => listTasks())
  handle(IPC.cancelTask, (id: string) => cancelTask(id))
  handle(IPC.pauseTask, (id: string) => pauseTask(id))
  handle(IPC.resumeTask, (id: string) => resumeTask(id))
  handle(IPC.clearFinishedTasks, () => clearFinishedTasks())

  ipcMain.handle(IPC.installLocalMod, async (_event, profileId: string) => {
    const result = await dialog.showOpenDialog({
      title: msg("Выберите файлы модов"),
      filters: [
        { name: msg("Моды"), extensions: ['jar', 'zip'] },
        { name: msg("Все файлы"), extensions: ['*'] }
      ],
      properties: ['openFile', 'multiSelections']
    })
    if (result.canceled) return
    for (const file of result.filePaths) await copyModFile(profileId, file)
    emitToast('success', msg('Установлено модов: {count}', { count: result.filePaths.length }))
  })

  ipcMain.handle(IPC.openFolder, async (_event, kind: 'root' | 'instances' | 'mods' | 'screenshots' | 'logs' | 'saves' | 'datapacks', requestedProfileId?: string) => {
    const profileId = requestedProfileId ?? getState().selectedProfileId
    const targets: Record<typeof kind, string> = {
      root: dirs.root,
      instances: dirs.instances,
      mods: modsDir(profileId),
      screenshots: screenshotsDir(profileId),
      logs: dirs.logs,
      saves: savesDir(profileId),
      datapacks: path.join(instanceDir(profileId), 'datapacks')
    }
    const target = targets[kind]
    await fs.ensureDir(target)
    await shell.openPath(target)
  })

  ipcMain.handle(IPC.windowAction, (_event, action: 'minimize' | 'maximize' | 'close') => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (action === 'minimize') win.minimize()
    else if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize()
    else win.close()
  })

  ipcMain.on('log:renderer', (_event, level: LogPayload['level'], message: string) => {
    emitLog(level, `[renderer] ${message}`)
  })
}

export function newId(): string {
  return uid()
}
