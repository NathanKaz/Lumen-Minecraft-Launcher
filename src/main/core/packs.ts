import path from 'node:path'
import fs from 'fs-extra'
import { dialog } from 'electron'
import { msg } from './i18n'
import { packsDir } from './paths'
import { setPackEnabled, setPackOrder } from './skins'
import { isCurseforgeId } from './curseforge'
import { emitToast } from './events'
import type { PackInfo, PackKind } from '@shared/types'

const GENERATED_SKIN_PACK = 'lumen-skin.zip'

export async function listPacks(profileId: string, kind: PackKind): Promise<PackInfo[]> {
  const dir = packsDir(profileId, kind)
  if (!(await fs.pathExists(dir))) return []

  const optionsPath = path.join(path.dirname(dir), 'options.txt')
  const options = await fs.pathExists(optionsPath) ? await fs.readFile(optionsPath, 'utf8') : ''
  const enabledNames = new Map<string, number>()
  if (kind === 'resource') {
    const match = options.match(/^resourcePacks:(.*)$/m)
    if (match) {
      try {
        const parsed = JSON.parse(match[1])
        if (Array.isArray(parsed)) {
          parsed.forEach((entry, index) => {
            if (typeof entry === 'string' && entry.startsWith('file/')) enabledNames.set(entry.slice(5), index)
          })
        }
      } catch {
        // Invalid JSON means no explicit enabled list.
      }
    }
  } else {
    const match = options.match(/^shaderPack:(.*)$/m)
    if (match?.[1]) enabledNames.set(match[1].trim(), 0)
  }

  const entries = (await fs.readdir(dir)).filter((entry) => /\.(zip|jar)$/i.test(entry))
  const result: PackInfo[] = []
  for (const fileName of entries) {
    const full = path.join(dir, fileName)
    const stat = await fs.stat(full).catch(() => null)
    if (!stat?.isFile()) continue
    const sidecar = await fs.readJson(`${full}.lumen.json`).catch(() => null)
    const global = await fs.pathExists(`${full}.lumen-global.json`)
    const projectId = typeof sidecar?.projectId === 'string' ? sidecar.projectId : undefined
    const source = sidecar?.source === 'modrinth' || sidecar?.source === 'curseforge'
      ? sidecar.source
      : projectId && isCurseforgeId(projectId) ? 'curseforge' : projectId ? 'modrinth' : undefined
    result.push({
      fileName,
      name: path.basename(fileName, path.extname(fileName)),
      kind,
      enabled: enabledNames.has(fileName),
      order: enabledNames.get(fileName) ?? Number.MAX_SAFE_INTEGER,
      size: stat.size,
      projectId,
      versionId: typeof sidecar?.versionId === 'string' ? sidecar.versionId : undefined,
      source,
      system: fileName === GENERATED_SKIN_PACK,
      global
    })
  }
  return kind === 'resource'
    ? result.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    : result.sort((a, b) => a.name.localeCompare(b.name))
}

export async function installPack(profileId: string, kind: PackKind): Promise<void> {
  const result = await dialog.showOpenDialog({
    title: msg(kind === 'resource' ? 'Выберите набор ресурсов' : 'Выберите набор шейдеров'),
    filters: [
      { name: msg('Файлы .zip'), extensions: ['zip'] },
      { name: msg('Все файлы'), extensions: ['*'] }
    ],
    properties: ['openFile']
  })
  if (result.canceled || !result.filePaths[0]) return

  await installPackFile(profileId, kind, result.filePaths[0])
}

/** Installs an already selected resource/shader pack archive. */
export async function installPackFile(profileId: string, kind: PackKind, source: string): Promise<void> {
  const target = packsDir(profileId, kind)
  await fs.ensureDir(target)
  const destination = path.join(target, path.basename(source))
  await fs.copy(source, destination, { overwrite: true })
  // A local archive with the same name must not inherit catalog install metadata.
  await fs.remove(`${destination}.lumen.json`).catch(() => undefined)
  emitToast('success', msg(kind === 'resource' ? 'Набор ресурсов установлен' : 'Набор шейдеров установлен'))
}

export async function togglePack(profileId: string, kind: PackKind, fileName: string, enabled: boolean): Promise<void> {
  if (fileName === GENERATED_SKIN_PACK) return
  await setPackEnabled(profileId, kind, fileName, enabled)
}

export async function reorderPacks(profileId: string, kind: PackKind, fileNames: string[]): Promise<void> {
  if (kind !== 'resource') return
  const installed = new Set((await listPacks(profileId, kind)).map((pack) => pack.fileName))
  const ordered = fileNames.map((fileName) => path.basename(fileName)).filter((fileName) => installed.has(fileName))
  await setPackOrder(profileId, ordered)
}

async function removePackFile(profileId: string, kind: PackKind, fileName: string): Promise<void> {
  const file = path.join(packsDir(profileId, kind), path.basename(fileName))
  if (await fs.pathExists(file)) await fs.remove(file)
  await fs.remove(`${file}.lumen.json`).catch(() => undefined)
  await setPackEnabled(profileId, kind, fileName, false)
}

export async function deletePack(profileId: string, kind: PackKind, fileName: string): Promise<void> {
  if (fileName === GENERATED_SKIN_PACK) return
  await removePackFile(profileId, kind, fileName)
  emitToast('success', msg(kind === 'resource' ? 'Набор ресурсов удалён' : 'Набор шейдеров удалён'))
}

export async function setPacksEnabled(
  profileId: string,
  kind: PackKind,
  fileNames: string[],
  enabled: boolean
): Promise<void> {
  for (const fileName of fileNames) {
    const name = path.basename(fileName)
    if (name === GENERATED_SKIN_PACK) continue
    await setPackEnabled(profileId, kind, name, enabled)
  }
}

export async function deletePacks(profileId: string, kind: PackKind, fileNames: string[]): Promise<void> {
  let removed = 0
  for (const fileName of fileNames) {
    const name = path.basename(fileName)
    if (name === GENERATED_SKIN_PACK) continue
    await removePackFile(profileId, kind, name)
    removed += 1
  }
  if (removed) emitToast('success', msg(kind === 'resource' ? 'Наборы ресурсов удалены' : 'Наборы шейдеров удалены'))
}
