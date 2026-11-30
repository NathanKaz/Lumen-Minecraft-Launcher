import path from 'node:path'
import fs from 'fs-extra'
import { dialog } from 'electron'
import { msg } from './i18n'
import { dirs, packsDir } from './paths'
import { getState } from './store'
import { ensureResourcePackEnabled, setPackEnabled } from './skins'
import { emitToast } from './events'
import type { GlobalResourcePack } from '@shared/types'

const registryPath = path.join(dirs.globalResourcePacks, 'registry.json')
const globalMarkerSuffix = '.lumen-global.json'
const generatedSkinPack = 'lumen-skin.zip'

/** Global packs live outside instances; only this launcher writes the registry. */
async function readRegistry(): Promise<GlobalResourcePack[]> {
  const saved = await fs.readJson(registryPath).catch(() => null)
  const entries: unknown[] = Array.isArray(saved?.packs) ? saved.packs : []
  return entries
    .filter((entry: unknown): entry is GlobalResourcePack => {
      if (!entry || typeof entry !== 'object') return false
      const candidate = entry as Partial<GlobalResourcePack>
      return typeof candidate.fileName === 'string' && candidate.fileName.length > 0
    })
    .map((entry) => ({
      fileName: path.basename(entry.fileName),
      name: typeof entry.name === 'string' && entry.name ? entry.name : packName(entry.fileName),
      enabled: entry.enabled !== false,
      size: typeof entry.size === 'number' ? entry.size : 0,
      addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : Date.now(),
      excludedProfileIds: Array.isArray(entry.excludedProfileIds)
        ? [...new Set(entry.excludedProfileIds.filter((id): id is string => typeof id === 'string'))]
        : []
    }))
}

async function writeRegistry(packs: GlobalResourcePack[]): Promise<void> {
  await fs.ensureDir(dirs.globalResourcePacks)
  await fs.writeJson(registryPath, { packs }, { spaces: 2 })
}

function packName(fileName: string): string {
  return path.basename(fileName, path.extname(fileName))
}

/** Every profile across all player accounts, deduplicated. */
export function allProfileIds(): string[] {
  const state = getState()
  const ids = new Set<string>()
  for (const profile of state.profiles ?? []) ids.add(profile.id)
  for (const account of state.accounts ?? []) {
    for (const profile of account.profiles ?? []) ids.add(profile.id)
  }
  return [...ids]
}

export async function listGlobalPacks(): Promise<GlobalResourcePack[]> {
  const registry = await readRegistry()
  const result: GlobalResourcePack[] = []
  for (const entry of registry) {
    const stat = await fs.stat(path.join(dirs.globalResourcePacks, entry.fileName)).catch(() => null)
    if (!stat?.isFile()) continue
    result.push({ ...entry, size: stat.size })
  }
  return result.sort((a, b) => a.addedAt - b.addedAt || a.name.localeCompare(b.name))
}

export async function addGlobalPack(): Promise<void> {
  const result = await dialog.showOpenDialog({
    title: msg('Выберите набор ресурсов для всех сборок'),
    filters: [
      { name: msg('Файлы .zip'), extensions: ['zip'] },
      { name: msg('Все файлы'), extensions: ['*'] }
    ],
    properties: ['openFile', 'multiSelections']
  })
  if (result.canceled || result.filePaths.length === 0) return

  await fs.ensureDir(dirs.globalResourcePacks)
  const registry = await readRegistry()
  let added = 0
  for (const source of result.filePaths) {
    const fileName = path.basename(source)
    if (fileName.toLowerCase() === generatedSkinPack) {
      emitToast('error', msg('Имя файла lumen-skin.zip зарезервировано лаунчером'))
      continue
    }
    const destination = path.join(dirs.globalResourcePacks, fileName)
    if (path.resolve(source) !== path.resolve(destination)) {
      await fs.copy(source, destination, { overwrite: true })
    }
    const existing = registry.find((entry) => entry.fileName === fileName)
    if (existing) {
      existing.enabled = true
      existing.addedAt = existing.addedAt || Date.now()
    } else {
      registry.push({
        fileName,
        name: packName(fileName),
        enabled: true,
        size: 0,
        addedAt: Date.now(),
        excludedProfileIds: []
      })
    }
    added += 1
  }
  if (!added) return
  await writeRegistry(registry)
  await syncGlobalPacks()
  emitToast('success', msg('Общий набор ресурсов добавлен'))
}

export async function toggleGlobalPack(fileName: string, enabled: boolean): Promise<void> {
  const registry = await readRegistry()
  const entry = registry.find((pack) => pack.fileName === path.basename(fileName))
  if (!entry) return
  entry.enabled = enabled
  await writeRegistry(registry)
  await syncGlobalPacks()
}

export async function deleteGlobalPack(fileName: string): Promise<void> {
  const name = path.basename(fileName)
  const registry = await readRegistry()
  await writeRegistry(registry.filter((entry) => entry.fileName !== name))
  await fs.remove(path.join(dirs.globalResourcePacks, name)).catch(() => undefined)
  await syncGlobalPacks()
  emitToast('success', msg('Общий набор ресурсов удалён'))
}

export async function setGlobalPackExclusions(fileName: string, profileIds: string[]): Promise<void> {
  const registry = await readRegistry()
  const entry = registry.find((pack) => pack.fileName === path.basename(fileName))
  if (!entry) return
  const known = new Set(allProfileIds())
  entry.excludedProfileIds = [...new Set(profileIds.filter((id) => typeof id === 'string' && known.has(id)))]
  await writeRegistry(registry)
  await syncGlobalPacks()
}

function appliesTo(entry: GlobalResourcePack, profileId: string): boolean {
  return entry.enabled && !entry.excludedProfileIds.includes(profileId)
}

/**
 * Copies enabled global packs into instance `resourcepacks` folders and enables
 * them through `options.txt`. Launcher-owned copies are removed when the pack is
 * disabled, excluded or deleted; user archives are never touched.
 */
export async function syncGlobalPacks(profileId?: string): Promise<void> {
  const registry = await readRegistry()
  const targets = profileId ? [profileId] : allProfileIds()
  for (const id of targets) await syncProfile(id, registry)
}

async function syncProfile(profileId: string, registry: GlobalResourcePack[]): Promise<void> {
  const dir = packsDir(profileId, 'resource')
  const active = new Map<string, GlobalResourcePack>()
  for (const entry of registry) {
    if (!appliesTo(entry, profileId)) continue
    const source = path.join(dirs.globalResourcePacks, entry.fileName)
    if (await fs.pathExists(source)) active.set(entry.fileName, entry)
  }

  const existing = (await fs.pathExists(dir)) ? await fs.readdir(dir) : []
  for (const name of existing) {
    if (!name.endsWith(globalMarkerSuffix)) continue
    const fileName = name.slice(0, -globalMarkerSuffix.length)
    if (active.has(fileName)) continue
    const marker = path.join(dir, name)
    await fs.remove(path.join(dir, fileName)).catch(() => undefined)
    await fs.remove(`${path.join(dir, fileName)}.lumen.json`).catch(() => undefined)
    await fs.remove(marker).catch(() => undefined)
    await setPackEnabled(profileId, 'resource', fileName, false)
  }

  if (active.size === 0) return
  await fs.ensureDir(dir)
  for (const [fileName, entry] of active) {
    const source = path.join(dirs.globalResourcePacks, fileName)
    const destination = path.join(dir, fileName)
    const markerPath = `${destination}${globalMarkerSuffix}`
    const sourceStat = await fs.stat(source)
    const marker = await fs.readJson(markerPath).catch(() => null)
    const destinationStat = await fs.stat(destination).catch(() => null)
    const upToDate = Boolean(
      marker &&
      destinationStat?.isFile() &&
      marker.size === sourceStat.size &&
      marker.mtimeMs === sourceStat.mtimeMs
    )
    if (!upToDate) {
      await fs.copy(source, destination, { overwrite: true })
      // A copied global archive must not inherit catalog metadata from an older
      // local pack that happened to use the same file name.
      await fs.remove(`${destination}.lumen.json`).catch(() => undefined)
      await fs.writeJson(markerPath, {
        global: true,
        size: sourceStat.size,
        mtimeMs: sourceStat.mtimeMs,
        syncedAt: Date.now(),
        pack: entry.fileName
      })
    }
    await ensureResourcePackEnabled(profileId, fileName)
  }
}
