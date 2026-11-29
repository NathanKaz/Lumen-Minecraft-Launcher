import path from 'node:path'
import fs from 'fs-extra'
import AdmZip from 'adm-zip'
import { msg } from './i18n'
import { dirs, instanceDir, modsDir, packsDir } from './paths'
import { downloadMany } from './downloader'
import { emitProgress, emitToast, uid } from './events'
import { fetchJson } from './http'
import { getState } from './store'
import { copyModFile } from './mods'
import { setPackEnabled } from './skins'
import { installModpackFromPath } from './modpacks'
import { importWorldFilePath } from './worlds'
import type {
  CatalogKind,
  CatalogProjectSource,
  ModVersionInfo,
  ModrinthProject,
  ModrinthProjectDetails
} from '@shared/types'

const CF_API = 'https://api.curseforge.com/v1'
const CF_GAME_ID = 432
/** CurseForge class ids for the project types shown in launcher catalogs. */
const CLASS_IDS: Record<CatalogKind, number> = {
  mod: 6,
  world: 17,
  modpack: 4471,
  datapack: 4546,
  resourcepack: 12,
  shader: 6552
}
const CATALOG_PATHS: Record<CatalogKind, string> = {
  mod: 'mc-mods',
  world: 'worlds',
  modpack: 'modpacks',
  datapack: 'data-packs',
  resourcepack: 'texture-packs',
  shader: 'shaders'
}
const MOD_LOADER_IDS: Record<string, number> = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 }

interface CfCategory {
  id: number
  name: string
}

interface CfMod {
  id: number
  classId?: number
  name: string
  slug: string
  summary: string
  thumbnailUrl?: string
  logo?: { thumbnailUrl?: string }
  links?: { websiteUrl?: string }
  downloadCount?: number
  categories?: CfCategory[]
  screenshots?: Array<{ url: string; title?: string }>
  latestFiles?: CfFile[]
  mainFileId?: number
  dateCreated?: string
  dateModified?: string
}

interface CfFile {
  id: number
  modId?: number
  fileName: string
  displayName?: string
  releaseType?: number
  fileLength?: number
  gameVersions?: string[]
  downloadUrl?: string
  hashes?: Array<{ algo: number; value: string }>
}

interface CfListResponse<T> {
  data: T[]
}

interface InstallOptions {
  signal?: AbortSignal
  taskId?: string
}

/** Numeric ids are CurseForge projects; Modrinth ids are slugs/UUIDs. */
export function isCurseforgeId(projectId: string): boolean {
  return /^\d+$/.test(projectId.trim())
}

function curseforgeKey(): string {
  const key = getState()?.settings.curseforgeApiKey?.trim()
  if (!key) throw new Error(msg('Укажите ключ API CurseForge в настройках лаунчера.'))
  return key
}

async function cfFetch<T>(endpoint: string, params: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(`${CF_API}${endpoint}`)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value))
  return fetchJson<T>(url.toString(), 30000, { 'x-api-key': curseforgeKey() })
}

function safeFileName(value: string): string {
  return path.basename(value).replace(/[^a-zA-Z0-9а-яА-ЯёЁ_\-. ]/g, '_').slice(0, 120) || 'curseforge.zip'
}

function websiteUrl(kind: CatalogKind, mod: CfMod): string {
  return mod.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/${CATALOG_PATHS[kind]}/${mod.slug}`
}

function versionsOf(files: CfFile[] | undefined): string[] {
  return [...new Set(files?.flatMap((file) => file.gameVersions ?? []) ?? [])].slice(0, 6)
}

function toProject(mod: CfMod, kind: CatalogKind): ModrinthProject {
  return {
    project_id: String(mod.id),
    slug: mod.slug,
    title: mod.name,
    description: mod.summary,
    icon_url: mod.thumbnailUrl ?? mod.logo?.thumbnailUrl ?? null,
    downloads: mod.downloadCount ?? 0,
    follow_count: 0,
    categories: mod.categories?.map((category) => category.name) ?? [],
    project_type: kind,
    versions: versionsOf(mod.latestFiles),
    source: 'curseforge',
    websiteUrl: websiteUrl(kind, mod),
    fileId: mod.mainFileId
  }
}

/** Searches one CurseForge section with the same query shape as Modrinth catalogs. */
export async function searchCurseforgeProjects(query: {
  kind: CatalogKind
  query: string
  gameVersion?: string
  loader?: string
  offset?: number
  limit?: number
  sort?: string
}): Promise<ModrinthProject[]> {
  const params: Record<string, string | number> = {
    gameId: CF_GAME_ID,
    classId: CLASS_IDS[query.kind],
    searchFilter: query.query,
    sortField: query.sort === 'updated' ? 3 : query.sort === 'newest' ? 2 : query.query ? 1 : 2,
    sortOrder: 'desc',
    pageSize: Math.min(50, Math.max(1, query.limit ?? 18)),
    index: Math.max(0, query.offset ?? 0)
  }
  if (query.gameVersion && query.kind !== 'world') params.gameVersion = query.gameVersion
  if (query.loader && query.loader !== 'vanilla' && MOD_LOADER_IDS[query.loader]) {
    params.modLoaderType = MOD_LOADER_IDS[query.loader]
  }
  const result = await cfFetch<CfListResponse<CfMod>>('/mods/search', params)
  return result.data.map((mod) => toProject(mod, query.kind))
}

/** CurseForge project details, mapped to the shared detail panel shape. */
export async function getCurseforgeProjectDetails(projectId: string): Promise<ModrinthProjectDetails> {
  const mod = await cfFetch<CfMod>(`/mods/${encodeURIComponent(projectId)}`)
  const [description, screenshots] = await Promise.all([
    cfFetch<CfListResponse<string>>(`/mods/${encodeURIComponent(projectId)}/description`).catch(() => ({ data: '' })),
    cfFetch<CfListResponse<{ url: string; title?: string }> | Array<{ url: string; title?: string }>>(
      `/mods/${encodeURIComponent(projectId)}/screenshots`
    ).catch(() => ({ data: [] }))
  ])
  const screenshotList = Array.isArray(screenshots) ? screenshots : screenshots.data
  const gallery = (screenshotList.length ? screenshotList : mod.screenshots ?? [])
    .map((image) => ({ url: image.url, title: image.title }))
  const kind = (Object.keys(CLASS_IDS) as CatalogKind[]).find((key) => CLASS_IDS[key] === mod.classId) ?? 'mod'
  return {
    ...toProject(mod, kind),
    body: typeof description.data === 'string' ? description.data : '',
    gallery,
    game_versions: versionsOf(mod.latestFiles),
    published: mod.dateCreated,
    updated: mod.dateModified
  }
}

function loadersOf(file: CfFile): string[] {
  return (file.gameVersions ?? [])
    .filter((version) => ['forge', 'fabric', 'neoforge', 'quilt'].includes(version.toLowerCase()))
    .map((version) => version.toLowerCase())
}

/** CurseForge files are exposed as versions so the detail panel can pin one. */
export async function getCurseforgeVersions(projectId: string): Promise<ModVersionInfo[]> {
  const listing = await cfFetch<CfListResponse<CfFile>>(`/mods/${encodeURIComponent(projectId)}/files`, { pageSize: 50 })
  return listing.data
    .filter((file) => /\.(jar|zip)$/i.test(file.fileName))
    .map((file) => ({
      id: String(file.id),
      project_id: String(file.modId ?? projectId),
      version_number: file.displayName || path.basename(file.fileName, path.extname(file.fileName)),
      name: file.fileName,
      game_versions: (file.gameVersions ?? []).filter((version) => /^\d/.test(version)),
      loaders: loadersOf(file),
      files: [{
        hashes: {
          sha1: file.hashes?.find((hash) => hash.algo === 1)?.value ?? '',
          sha512: ''
        },
        url: file.downloadUrl ?? '',
        primary: true,
        filename: file.fileName,
        size: file.fileLength ?? 0
      }]
    }))
}

async function filesOf(projectId: string): Promise<CfFile[]> {
  const listing = await cfFetch<CfListResponse<CfFile>>(`/mods/${encodeURIComponent(projectId)}/files`, { pageSize: 50 })
  return listing.data
}

function fileScore(file: CfFile, gameVersion?: string, loader?: string): number {
  let score = file.releaseType === 1 ? 100 : 0
  if (gameVersion && file.gameVersions?.includes(gameVersion)) score += 40
  if (loader && loader !== 'vanilla' && file.gameVersions?.some((value) => value.toLowerCase() === loader)) score += 20
  return score
}

/** Picks a compatible stable file, falling back to the newest available one. */
export async function resolveCurseforgeFile(
  projectId: string,
  opts: { gameVersion?: string; loader?: string; fileId?: string; extensions?: RegExp } = {}
): Promise<CfFile> {
  const files = await filesOf(projectId)
  const extensions = opts.extensions ?? /\.(jar|zip)$/i
  const candidates = files.filter((file) => extensions.test(file.fileName))
  if (!candidates.length) throw new Error(msg('У проекта CurseForge нет файла для установки'))
  if (opts.fileId) {
    const pinned = candidates.find((file) => String(file.id) === opts.fileId)
    if (pinned) return pinned
  }
  return [...candidates].sort((a, b) =>
    fileScore(b, opts.gameVersion, opts.loader) - fileScore(a, opts.gameVersion, opts.loader) || b.id - a.id
  )[0]
}

/** Resolves a direct download task for a known CurseForge file id. */
export async function curseforgeFileDownload(projectId: string, fileId: string): Promise<{ url: string; sha1?: string; size: number; filename: string }> {
  const file = await cfFetch<CfFile>(`/mods/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`)
  const url = file.downloadUrl
    ?? (await cfFetch<{ data: string }>(`/mods/${encodeURIComponent(projectId)}/files/${file.id}/download-url`)).data
  return {
    url,
    sha1: file.hashes?.find((hash) => hash.algo === 1)?.value,
    size: file.fileLength ?? 0,
    filename: file.fileName
  }
}

async function downloadFile(file: CfFile, kind: CatalogKind, label: string, opts?: InstallOptions): Promise<string> {
  const url = file.downloadUrl
    ?? (await cfFetch<{ data: string }>(`/mods/${encodeURIComponent(String(file.modId ?? 0))}/files/${file.id}/download-url`)).data
  const extension = path.extname(file.fileName).toLowerCase() || '.zip'
  const destination = path.join(dirs.cache, `curseforge-${uid()}${extension}`)
  await fs.ensureDir(dirs.cache)
  emitProgress({
    phase: kind === 'world' ? 'world' : kind === 'modpack' ? 'modpack' : 'mod',
    message: msg('Скачивание {name}', { name: file.fileName }),
    percent: 0,
    current: 0,
    total: 1,
    bytes: 0,
    totalBytes: 0,
    speed: 0,
    taskId: opts?.taskId
  })
  await downloadMany(
    [{
      url,
      dest: destination,
      sha1: file.hashes?.find((hash) => hash.algo === 1)?.value,
      size: file.fileLength,
      label: file.fileName
    }],
    kind === 'world' ? 'world' : 'mod',
    label,
    1,
    opts
  )
  return destination
}

async function writeSidecar(destination: string, projectId: string, fileId: number): Promise<void> {
  await fs.writeJson(`${destination}.lumen.json`, { projectId, versionId: String(fileId), source: 'curseforge' }).catch(() => undefined)
}

async function installDatapack(profileId: string, archive: string, fallbackName: string): Promise<void> {
  const temp = path.join(dirs.cache, `cf-datapack-${uid()}`)
  await fs.ensureDir(temp)
  try {
    const zip = new AdmZip(archive)
    if (zip.getEntries().some((entry) => entry.entryName.split('/').includes('..'))) {
      throw new Error(msg('Архив содержит небезопасные пути'))
    }
    const marker = zip.getEntries().find((entry) => /(^|\/)pack\.mcmeta$/i.test(entry.entryName))
    zip.extractAllTo(temp, true)
    const prefix = marker ? path.posix.dirname(marker.entryName) : ''
    const source = !prefix || prefix === '.' || prefix === '/' ? temp : path.join(temp, prefix)
    const target = path.join(instanceDir(profileId), 'datapacks')
    await fs.ensureDir(target)
    let destination = path.join(target, safeFileName(fallbackName))
    for (let index = 2; await fs.pathExists(destination); index++) {
      destination = path.join(target, `${safeFileName(fallbackName)}-${index}`)
    }
    await fs.copy(source, destination, { overwrite: true })
  } finally {
    await fs.remove(temp)
  }
}

interface CurseManifest {
  name?: string
  version?: string
  minecraft?: { version?: string; modLoaders?: Array<{ id?: string; primary?: boolean }> }
  files?: Array<{ projectId: number; fileId: number; required?: boolean }>
  overrides?: string
}

/** Converts a CurseForge modpack ZIP into an .mrpack so the existing installer can do the work. */
async function installCurseforgeModpack(archive: string, opts?: InstallOptions): Promise<void> {
  const zip = new AdmZip(archive)
  const manifestEntry = zip.getEntry('manifest.json')
  if (!manifestEntry) throw new Error(msg('Архив модпака CurseForge не содержит manifest.json'))
  const manifest = JSON.parse(manifestEntry.getData().toString('utf8')) as CurseManifest
  const gameVersion = manifest.minecraft?.version ?? ''
  if (!gameVersion) throw new Error(msg('Не удалось определить версию Minecraft в модпаке CurseForge'))
  const loaderEntry = manifest.minecraft?.modLoaders?.find((entry) => entry.primary) ?? manifest.minecraft?.modLoaders?.[0]
  const loaderId = (loaderEntry?.id ?? '').split('-')[0].toLowerCase()
  const loaderVersion = (loaderEntry?.id ?? '').slice(loaderId.length + 1)
  const dependencies: Record<string, string> = { minecraft: gameVersion }
  if (loaderId && ['forge', 'fabric', 'neoforge'].includes(loaderId)) dependencies[loaderId] = loaderVersion

  const entries = (manifest.files ?? []).filter((entry) => entry.required !== false)
  const files: Array<{ path: string; downloads: string[]; fileSize?: number }> = []
  const concurrency = 6
  emitProgress({
    phase: 'modpack',
    message: msg('Подготовка модпака CurseForge'),
    percent: 5,
    current: 0,
    total: entries.length,
    bytes: 0,
    totalBytes: 0,
    speed: 0,
    taskId: opts?.taskId
  })
  for (let index = 0; index < entries.length; index += concurrency) {
    const batch = entries.slice(index, index + concurrency)
    const resolved = await Promise.all(batch.map(async (entry) => {
      const file = await cfFetch<CfFile>(`/mods/${entry.projectId}/files/${entry.fileId}`)
      const url = file.downloadUrl
        ?? (await cfFetch<{ data: string }>(`/mods/${entry.projectId}/files/${entry.fileId}/download-url`)).data
      return {
        path: `mods/${safeFileName(file.fileName || `${entry.projectId}-${entry.fileId}.jar`)}`,
        downloads: [url],
        fileSize: file.fileLength
      }
    }))
    files.push(...resolved)
    emitProgress({
      phase: 'modpack',
      message: msg('Подготовка модпака CurseForge'),
      percent: 5 + Math.round(((index + batch.length) / Math.max(1, entries.length)) * 15),
      current: index + batch.length,
      total: entries.length,
      bytes: 0,
      totalBytes: 0,
      speed: 0,
      taskId: opts?.taskId
    })
  }

  const mrpack = new AdmZip()
  mrpack.addFile('modrinth.index.json', Buffer.from(JSON.stringify({
    name: manifest.name?.trim() || 'CurseForge modpack',
    versionId: manifest.version || '1.0.0',
    summary: msg('Модпак CurseForge'),
    dependencies,
    files
  })))
  const overridePrefix = `${(manifest.overrides ?? 'overrides').replace(/^\/+/, '')}/`
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory || !entry.entryName.startsWith(overridePrefix)) continue
    mrpack.addFile(entry.entryName.slice(overridePrefix.length), entry.getData())
  }

  const temp = path.join(dirs.cache, `cf-modpack-${uid()}.mrpack`)
  await fs.ensureDir(dirs.cache)
  await fs.writeFile(temp, mrpack.toBuffer())
  try {
    await installModpackFromPath(temp, opts)
  } finally {
    await fs.remove(temp)
  }
}

/** Installs a CurseForge project into an instance (or a new one for modpacks). */
export async function installCurseforgeProject(
  profileId: string,
  kind: CatalogKind,
  projectId: string,
  opts?: InstallOptions,
  fileId?: string
): Promise<void> {
  if (kind === 'modpack') {
    const file = await resolveCurseforgeFile(projectId, { fileId, extensions: /\.zip$/i })
    const archive = await downloadFile(file, kind, msg('Скачивание модпака CurseForge'), opts)
    try {
      await installCurseforgeModpack(archive, opts)
    } finally {
      await fs.remove(archive)
    }
    return
  }

  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const extensions = kind === 'world' ? /\.(zip|mcworld)$/i : /\.(jar|zip)$/i
  const file = await resolveCurseforgeFile(projectId, {
    gameVersion: profile.versionId,
    loader: profile.loader,
    fileId,
    extensions
  })

  if (kind === 'mod') {
    const archive = await downloadFile(file, kind, msg('Скачивание мода CurseForge'), opts)
    try {
      const destination = path.join(modsDir(profileId), safeFileName(file.fileName))
      await fs.ensureDir(modsDir(profileId))
      await fs.copy(archive, destination, { overwrite: true })
      await writeSidecar(destination, projectId, file.id)
      emitToast('success', msg('Мод CurseForge установлен в сборку'))
    } finally {
      await fs.remove(archive)
    }
    return
  }

  if (kind === 'resourcepack' || kind === 'shader') {
    const packKind: 'resource' | 'shader' = kind === 'resourcepack' ? 'resource' : 'shader'
    const archive = await downloadFile(file, kind, msg('Скачивание файла CurseForge'), opts)
    try {
      const target = packsDir(profileId, packKind)
      await fs.ensureDir(target)
      const destination = path.join(target, safeFileName(file.fileName))
      await fs.copy(archive, destination, { overwrite: true })
      await writeSidecar(destination, projectId, file.id)
      await setPackEnabled(profileId, packKind, path.basename(destination), true)
      emitToast('success', msg(kind === 'resourcepack' ? 'Набор ресурсов установлен' : 'Набор шейдеров установлен'))
    } finally {
      await fs.remove(archive)
    }
    return
  }

  const archive = await downloadFile(file, kind, msg('Скачивание файла CurseForge'), opts)
  try {
    if (kind === 'datapack') {
      await installDatapack(profileId, archive, path.basename(file.fileName, path.extname(file.fileName)))
      emitToast('success', msg('Набор данных установлен'))
    } else {
      await importWorldFilePath(profileId, archive)
    }
  } finally {
    await fs.remove(archive)
  }
}

export function curseProjectSource(projectId: string): CatalogProjectSource | undefined {
  return isCurseforgeId(projectId) ? 'curseforge' : undefined
}
