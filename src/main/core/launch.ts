import path from 'node:path'
import os from 'node:os'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { msg } from './i18n'
import fs from 'fs-extra'
import { dirs, instanceDir, versionDir } from './paths'
import { getState, updateProfile } from './store'
import { ensureFreshMicrosoftToken } from './msa'
import { emitGameMetrics, emitGameStatus, emitGameStatuses, emitLog, emitProgress, emitToast } from './events'
import { findJava, inspectJava, requiredJavaMajor } from './java'
import { ensureJava } from './javaInstall'
import { argValues, classpathLibraries, extractNatives, resolveVersion, type VersionJson } from './install'
import { applySkinResourcePack } from './skins'
import { syncGlobalPacks } from './globalPacks'
import { APP_VERSION } from '@shared/version'
import { mergeEnvVars } from '@shared/envVars'
import type { GameMetrics, GameMetricsMap, GameStatus, GameStatusMap, JavaInfo } from '@shared/types'

const execFileAsync = promisify(execFile)

interface GameSession {
  profileId: string
  child: ChildProcess
  status: GameStatus
  startedAt: number
  memory: number
  /** Previous cumulative CPU seconds, used on Windows where `ps` is unavailable. */
  cpuSeconds?: number
  cpuAt?: number
}

const sessions = new Map<string, GameSession>()
const launching = new Set<string>()
const exitListeners = new Set<(profileId: string) => void>()
let lastStatus: GameStatus = 'idle'
let launchChain: Promise<unknown> = Promise.resolve()
let metricsTimer: NodeJS.Timeout | null = null
let metricsBusy = false

export function getStatus(): GameStatus {
  const values = [...sessions.values()].map((session) => session.status)
  if (values.includes('starting')) return 'starting'
  if (values.includes('running')) return 'running'
  return lastStatus === 'starting' || lastStatus === 'running' ? 'stopped' : lastStatus
}

export function getGameStatuses(): GameStatusMap {
  const result: GameStatusMap = {}
  for (const [profileId, session] of sessions) result[profileId] = session.status
  return result
}

export function getGameMetrics(): GameMetricsMap {
  const result: GameMetricsMap = {}
  for (const [profileId, session] of sessions) {
    if (!session.child.pid) continue
    result[profileId] = {
      pid: session.child.pid,
      cpuPercent: 0,
      memoryMb: 0,
      startedAt: session.startedAt
    }
  }
  return result
}

export function isProfileRunning(profileId: string): boolean {
  const status = sessions.get(profileId)?.status
  return status === 'running' || status === 'starting'
}

/** Notified when a game process exits (or fails to start) for one build. */
export function onProfileExit(listener: (profileId: string) => void): () => void {
  exitListeners.add(listener)
  return () => exitListeners.delete(listener)
}

/** Resolves when the given build has no running game session left. */
export function waitForProfileExit(profileId: string): Promise<void> {
  return new Promise((resolve) => {
    const unsubscribe = onProfileExit((id) => {
      if (id !== profileId) return
      unsubscribe()
      resolve()
    })
    if (!isProfileRunning(profileId)) {
      unsubscribe()
      resolve()
    }
  })
}

function notifyProfileExit(profileId: string): void {
  for (const listener of [...exitListeners]) listener(profileId)
}

export function stopGame(profileId?: string): void {
  const targets = [...sessions.values()].filter((session) => !profileId || session.profileId === profileId)
  if (targets.length === 0) return
  emitLog('info', msg(targets.length > 1 ? 'Остановка игр...' : 'Остановка игры...'))
  for (const session of targets) {
    if (session.child && !session.child.killed) {
      session.child.kill('SIGTERM')
      const handle = setTimeout(() => session.child?.kill('SIGKILL'), 4000)
      handle.unref()
    }
    setStatus(session, 'stopped')
  }
}

function setStatus(session: GameSession, value: GameStatus): void {
  session.status = value
  lastStatus = value
  emitGameStatuses(getGameStatuses())
  emitGameStatus(getStatus())
  syncMetricsTimer()
}

async function readMetrics(session: GameSession): Promise<GameMetrics | null> {
  const pid = session.child.pid
  if (!pid || session.child.killed) return null
  try {
    if (process.platform === 'win32') {
      const command = `(Get-Process -Id ${pid} | ForEach-Object { "{0} {1}" -f $_.CPU, [math]::Round($_.WorkingSet64/1MB,1) })`
      const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', command], { timeout: 2000 })
      const [cpuRaw, memoryRaw] = stdout.trim().split(/\s+/)
      const now = Date.now()
      const elapsed = Math.max(1, (now - (session.cpuAt ?? session.startedAt)) / 1000)
      const cpuTotal = Number(cpuRaw)
      const cpuPercent = session.cpuSeconds === undefined
        ? 0
        : Math.max(0, Math.min(100, Math.round(((cpuTotal - session.cpuSeconds) / elapsed) * 100)))
      session.cpuSeconds = cpuTotal
      session.cpuAt = now
      return { pid, cpuPercent, memoryMb: Number(memoryRaw) || 0, startedAt: session.startedAt }
    }
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', '%cpu=,rss='], { timeout: 2000 })
    const [cpuRaw, rssRaw] = stdout.trim().split(/\s+/)
    return {
      pid,
      cpuPercent: Number(cpuRaw) || 0,
      memoryMb: Math.round((Number(rssRaw) || 0) / 1024),
      startedAt: session.startedAt
    }
  } catch {
    return null
  }
}

async function refreshMetrics(): Promise<void> {
  if (metricsBusy) return
  metricsBusy = true
  try {
    const active = [...sessions.values()].filter((session) => session.status === 'running' || session.status === 'starting')
    const entries = await Promise.all(active.map(async (session) => [session.profileId, await readMetrics(session)] as const))
    const result: GameMetricsMap = {}
    for (const [profileId, metrics] of entries) if (metrics) result[profileId] = metrics
    emitGameMetrics(result)
  } finally {
    metricsBusy = false
  }
}

function syncMetricsTimer(): void {
  const active = [...sessions.values()].some((session) => session.status === 'running' || session.status === 'starting')
  if (active && !metricsTimer) {
    metricsTimer = setInterval(() => { void refreshMetrics() }, 2000)
    metricsTimer.unref()
    void refreshMetrics()
  } else if (!active && metricsTimer) {
    clearInterval(metricsTimer)
    metricsTimer = null
    emitGameMetrics({})
  }
}

/** Splits a user-provided JVM argument string, honoring single/double quotes. */
function splitJvmArgs(input: string): string[] {
  const result: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let escaped = false
  for (const char of input) {
    if (escaped) {
      current += char
      escaped = false
    } else if (char === '\\' && quote === '"') {
      escaped = true
    } else if (quote) {
      if (char === quote) quote = null
      else current += char
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (/\s/.test(char)) {
      if (current) result.push(current)
      current = ''
    } else {
      current += char
    }
  }
  if (current) result.push(current)
  return result
}

export interface LaunchOptions {
  /** Folder name of a local save to open immediately (Quick Play). */
  world?: string
  /** Server address to connect to immediately (Quick Play). */
  server?: string
}

/**
 * Forge/NeoForge bootstrap a patched Minecraft jar themselves. Putting the
 * vanilla jar from `inheritsFrom` on the classpath as well gives two modules
 * exporting `net.minecraft.*`, which fails Java module resolution before the
 * game starts. Fabric and vanilla clients still need that jar.
 */
function bootstrapsMinecraft(version: VersionJson): boolean {
  return version.mainClass === 'cpw.mods.bootstraplauncher.BootstrapLauncher'
    || version.mainClass === 'net.minecraftforge.bootstrap.ForgeBootstrap'
}

/** Quick Play arguments only exist in 1.20.5+ and are ignored by older clients. */
function supportsQuickPlay(versionId: string): boolean {
  const match = /^1\.(\d+)(?:\.(\d+))?$/.exec(versionId)
  if (!match) return false
  const minor = Number(match[1])
  const patch = Number(match[2] ?? 0)
  return minor > 20 || (minor === 20 && patch >= 5)
}

/**
 * Serializes the pre-launch phase: MSA token refresh and native extraction are
 * shared resources, so two simultaneous starts must not race there.
 */
export function launchGame(profileId: string, options: LaunchOptions = {}): Promise<void> {
  if (launching.has(profileId)) return Promise.reject(new Error(msg('Игра уже запускается')))
  launching.add(profileId)
  const run = launchChain.then(() => launchGameInner(profileId, options))
  launchChain = run.catch(() => undefined)
  return run.finally(() => launching.delete(profileId))
}

async function launchGameInner(profileId: string, options: LaunchOptions): Promise<void> {
  if (sessions.has(profileId)) throw new Error(msg('Игра уже запущена'))
  // Refreshes silently when needed so the game always receives a valid token.
  await ensureFreshMicrosoftToken()
  const state = getState()
  const profile = state.profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))

  const quickPlay = supportsQuickPlay(profile.versionId)
    ? { world: options.world?.trim() || undefined, server: options.server?.trim() || undefined }
    : { world: undefined, server: undefined }
  if ((options.world || options.server) && !quickPlay.world && !quickPlay.server) {
    emitLog('warn', msg('Быстрый запуск недоступен в версии {version} — открывается обычная игра', { version: profile.versionId }))
  }

  const versionId = profile.loaderVersionId ?? profile.versionId
  const version = await resolveVersion(versionId)
  const required = requiredJavaMajor(profile.versionId)
  const configuredJava = (profile.javaPath || state.settings.javaPath || '').trim()
  let selectedJava: JavaInfo
  if (configuredJava) {
    const inspected = await inspectJava(configuredJava)
    if (!inspected || inspected.major < required) {
      const problem = !inspected
        ? msg('Java не найдена по пути: {path}. Укажите корректный путь в настройках.', { path: configuredJava })
        : msg('Выбранная Java не подходит: нужна Java {major}+', { major: required })
      if (state.settings.autoInstallJava === false) throw new Error(problem)
      emitLog('warn', problem)
      emitLog('info', msg('Поиск совместимой Java...'))
      selectedJava = await ensureJava(required, profileId)
    } else {
      selectedJava = inspected
    }
  } else {
    const java = await findJava(required)
    if (java.valid) {
      selectedJava = java
    } else {
      emitLog('info', msg('Поиск совместимой Java...'))
      selectedJava = await ensureJava(required, profileId)
    }
  }
  const javaPath = selectedJava.path

  const clientJar = path.join(versionDir(profile.versionId), `${profile.versionId}.jar`)
  if (!(await fs.pathExists(clientJar))) {
    throw new Error(msg('Клиент Minecraft {version} не установлен. Нажмите «Установить» или «Проверить файлы».', { version: profile.versionId }))
  }

  emitProgress({
    phase: 'launch',
    message: msg("Запуск Minecraft"),
    percent: 50,
    current: 0,
    total: 1,
    bytes: 0,
    totalBytes: 0,
    speed: 0
  })

  const directory = instanceDir(profileId)
  await fs.ensureDir(directory)
  await fs.ensureDir(path.join(directory, 'mods'))

  // Keep global packs in sync before the skin pack so the skin keeps priority.
  await syncGlobalPacks(profileId)
  await applySkinResourcePack(profileId)

  extractNatives({ ...version, id: version.id })

  const features = {
    has_custom_resolution: !state.settings.fullscreen,
    has_quick_play_singleplayer: Boolean(quickPlay.world),
    has_quick_play_multiplayer: Boolean(quickPlay.server),
    has_quick_play_realms: false
  }
  const replacements: Record<string, string> = {
    auth_player_name: state.account.name,
    auth_uuid: state.account.uuid,
    auth_access_token: state.account.token,
    auth_session: state.account.token,
    clientid: state.account.uuid,
    auth_xuid: state.account.xuid ?? '',
    quickPlayPath: '',
    quickPlaySingleplayer: quickPlay.world ?? '',
    quickPlayMultiplayer: quickPlay.server ?? '',
    quickPlayRealms: '',
    user_properties: '{}',
    user_type: state.account.type === 'microsoft' ? 'mojang' : 'legacy',
    version_name: version.id,
    version_type: version.type ?? 'release',
    game_directory: directory,
    assets_root: dirs.assets,
    game_assets: path.join(dirs.assets, 'virtual', 'legacy'),
    assets_index_name: version.assetIndex?.id ?? 'legacy',
    natives_directory: path.join(versionDir(version.id), 'natives'),
    launcher_name: 'LumenLauncher',
    launcher_version: APP_VERSION,
    classpath_separator: path.delimiter,
    library_directory: dirs.libraries,
    resolution_width: String(state.settings.width),
    resolution_height: String(state.settings.height),
    path: version.logging?.client ? path.join(versionDir(version.id), version.logging.client.file.id) : ''
  }
  const classpath = [
    ...(bootstrapsMinecraft(version) ? [] : [clientJar]),
    ...classpathLibraries(version)
  ].join(path.delimiter)
  replacements.classpath = classpath

  const substitute = (value: string): string =>
    typeof value === 'string'
      ? value.replace(/\$\{([^}]+)\}/g, (match, key: string) => replacements[key] ?? match)
      : ''

  const memory = profile.memory ?? state.settings.memory
  const activeMemory = [...sessions.values()]
    .filter((session) => session.status === 'running' || session.status === 'starting')
    .reduce((sum, session) => sum + session.memory, 0)
  if (activeMemory > 0 && activeMemory + memory > os.freemem() / 1024 / 1024) {
    emitLog('warn', msg('Суммарная память запущенных игр превышает свободную память системы'))
    emitToast('info', msg('Запущено несколько игр — возможна нехватка памяти'))
  }
  const jvmArgs: string[] = [
    `-Xmx${memory}M`,
    `-Xms${Math.min(memory, 512)}M`,
    '-Dfile.encoding=UTF-8',
    ...argValues(version.arguments?.jvm, features).map(substitute)
  ]

  if (profile.jvmArgs?.trim()) {
    jvmArgs.push(...splitJvmArgs(profile.jvmArgs).map(substitute))
  }

  if (!version.arguments?.jvm?.length) {
    jvmArgs.push(`-Djava.library.path=${replacements.natives_directory}`, '-cp', classpath)
  }

  const gameArgs = version.arguments?.game?.length
    ? argValues(version.arguments.game, features).map(substitute)
    : (version.minecraftArguments ?? '').split(/\s+/).filter(Boolean).map(substitute)

  const args = [...jvmArgs, version.mainClass ?? 'net.minecraft.client.main.Main', ...gameArgs]
  emitLog('info', `Java ${selectedJava.version}: ${javaPath}`)
  emitLog('info', msg('Версия: {version} · Память: {memory} МБ ({scope})', {
    version: version.id,
    memory,
    scope: profile.memory === undefined ? msg("глобально") : msg("своя")
  }))

  // Build variables override global ones; values may use launcher placeholders.
  const envOverrides = mergeEnvVars(state.settings.envVars, profile.envVars)
  const gameEnv: NodeJS.ProcessEnv = { ...process.env }
  for (const [key, value] of Object.entries(envOverrides)) gameEnv[key] = substitute(value)
  if (Object.keys(envOverrides).length > 0) {
    emitLog('info', msg('Переменные окружения: {count}', { count: Object.keys(envOverrides).length }))
  }

  const child = spawn(javaPath, args, {
    cwd: directory,
    windowsHide: true,
    env: gameEnv
  })
  const startedAt = Date.now()
  const session: GameSession = { profileId, child, status: 'running', startedAt, memory, cpuAt: startedAt }
  sessions.set(profileId, session)
  setStatus(session, 'running')
  emitProgress({
    phase: 'launch',
    message: msg("Игра запущена"),
    percent: 100,
    current: 1,
    total: 1,
    bytes: 0,
    totalBytes: 0,
    speed: 0
  })

  const consume = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) emitLog('game', line)
  }
  child.stdout?.on('data', consume)
  child.stderr?.on('data', consume)
  child.on('error', (error) => {
    emitLog('error', error.message)
    setStatus(session, 'crashed')
    sessions.delete(profileId)
    notifyProfileExit(profileId)
    emitGameStatuses(getGameStatuses())
  })
  child.on('close', (code) => {
    const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000))
    updateProfile(profileId, { lastPlayed: Date.now(), playtimeMinutes: profile.playtimeMinutes + minutes })
    emitLog('info', msg('Игра завершилась с кодом {code}', { code: code ?? 0 }))
    setStatus(session, code === 0 ? 'stopped' : 'crashed')
    sessions.delete(profileId)
    notifyProfileExit(profileId)
    emitGameStatuses(getGameStatuses())
  })
}
