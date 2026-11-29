import path from 'node:path'
import fs from 'fs-extra'
import { msg } from './i18n'
import { emitLog, emitProgress, emitToast, uid } from './events'
import { fetchJson } from './http'
import { downloadMany } from './downloader'
import { dirs, packsDir } from './paths'
import { getState } from './store'
import { listPacks } from './packs'
import { curseforgeFileDownload, resolveCurseforgeFile } from './curseforge'
import type { PackInfo, PackKind, PackUpdateInfo } from '@shared/types'

const API = 'https://api.modrinth.com/v2'

interface PackVersion {
  id: string
  version_number: string
  game_versions: string[]
  files: Array<{ url: string; primary: boolean; filename: string; size: number; hashes?: { sha1?: string } }>
}

interface LatestPack {
  id: string
  version: string
  url: string
  sha1?: string
  size: number
  filename: string
}

function pickZip(version: PackVersion | undefined): PackVersion['files'][number] | undefined {
  if (!version) return undefined
  return version.files.find((file) => file.primary && /\.zip$/i.test(file.filename))
    ?? version.files.find((file) => /\.zip$/i.test(file.filename))
}

async function modrinthVersions(projectId: string): Promise<PackVersion[]> {
  return fetchJson<PackVersion[]>(`${API}/project/${encodeURIComponent(projectId)}/version`)
}

async function findLatest(pack: PackInfo, gameVersion: string): Promise<LatestPack | null> {
  if (pack.source === 'curseforge') {
    const file = await resolveCurseforgeFile(pack.projectId!, { gameVersion, extensions: /\.zip$/i })
    return {
      id: String(file.id),
      version: file.displayName || path.basename(file.fileName, path.extname(file.fileName)),
      url: '',
      sha1: file.hashes?.find((hash) => hash.algo === 1)?.value,
      size: file.fileLength ?? 0,
      filename: file.fileName
    }
  }
  const versions = await modrinthVersions(pack.projectId!)
  const compatible = versions.filter((version) =>
    version.game_versions.length === 0 || version.game_versions.includes(gameVersion)
  )
  const latest = compatible.find((version) => pickZip(version)) ?? versions.find((version) => pickZip(version))
  const file = pickZip(latest)
  if (!latest || !file) return null
  return {
    id: latest.id,
    version: latest.version_number,
    url: file.url,
    sha1: file.hashes?.sha1,
    size: file.size,
    filename: file.filename
  }
}

export async function checkPackUpdates(profileId: string, kind: PackKind): Promise<PackUpdateInfo[]> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const packs = (await listPacks(profileId, kind)).filter((pack) => Boolean(pack.projectId))
  const result: PackUpdateInfo[] = []
  for (const pack of packs) {
    try {
      const latest = await findLatest(pack, profile.versionId)
      if (!latest || latest.id === pack.versionId) continue
      const current = pack.source === 'curseforge'
        ? pack.versionId ?? ''
        : (await modrinthVersions(pack.projectId!)).find((version) => version.id === pack.versionId)?.version_number ?? pack.versionId ?? ''
      result.push({
        fileName: pack.fileName,
        name: pack.name,
        kind,
        currentVersion: current,
        latestVersion: latest.version,
        projectId: pack.projectId!,
        source: pack.source === 'curseforge' ? 'curseforge' : 'modrinth'
      })
    } catch (error) {
      emitLog('warn', msg('Не удалось проверить обновление пака {name}: {error}', { name: pack.name, error: String(error) }))
    }
  }
  return result
}

/** Shared download step; keeps the original archive name so its enabled state survives. */
export async function updatePack(profileId: string, kind: PackKind, fileName: string, versionId?: string): Promise<void> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const pack = (await listPacks(profileId, kind)).find((entry) => entry.fileName === fileName)
  if (!pack?.projectId) throw new Error(msg('Этот пак установлен локально и не поддерживает обновления'))
  let latest = await findLatest(pack, profile.versionId)
  if (!latest) throw new Error(msg('Для проекта {id} нет доступных версий', { id: pack.projectId }))
  if (versionId && versionId !== latest.id) {
    if (pack.source === 'curseforge') {
      const file = await curseforgeFileDownload(pack.projectId, versionId)
      latest = { id: versionId, version: path.basename(file.filename, path.extname(file.filename)), ...file }
    } else {
      const versions = await modrinthVersions(pack.projectId)
      const selected = versions.find((version) => version.id === versionId)
      const file = pickZip(selected)
      if (!selected || !file) throw new Error(msg('Версия {id} не найдена', { id: versionId }))
      latest = { id: selected.id, version: selected.version_number, url: file.url, sha1: file.hashes?.sha1, size: file.size, filename: file.filename }
    }
  }
  const download = pack.source === 'curseforge'
    ? await curseforgeFileDownload(pack.projectId, latest.id)
    : { url: latest.url, sha1: latest.sha1, size: latest.size, filename: latest.filename }
  const targetDir = packsDir(profileId, kind)
  await fs.ensureDir(dirs.cache)
  const temp = path.join(dirs.cache, `pack-${uid()}${path.extname(download.filename) || '.zip'}`)
  emitProgress({
    phase: 'mod',
    message: msg('Обновление {name}', { name: pack.name }),
    percent: 0,
    current: 0,
    total: 1,
    bytes: 0,
    totalBytes: 0,
    speed: 0
  })
  try {
    await downloadMany(
      [{ url: download.url, dest: temp, sha1: download.sha1, size: download.size, label: download.filename }],
      'mod',
      pack.name,
      1
    )
    await fs.copy(temp, path.join(targetDir, fileName), { overwrite: true })
    await fs.writeJson(`${path.join(targetDir, fileName)}.lumen.json`, {
      projectId: pack.projectId,
      versionId: latest.id,
      source: pack.source === 'curseforge' ? 'curseforge' : 'modrinth'
    })
    emitToast('success', msg('Пак {name} обновлён до версии {version}', { name: pack.name, version: latest.version }))
  } finally {
    await fs.remove(temp).catch(() => undefined)
  }
}

export async function updateAllPacks(profileId: string, kind: PackKind): Promise<number> {
  const updates = await checkPackUpdates(profileId, kind)
  let count = 0
  for (const update of updates) {
    try {
      await updatePack(profileId, kind, update.fileName)
      count += 1
    } catch (error) {
      emitLog('error', String(error))
    }
  }
  return count
}
