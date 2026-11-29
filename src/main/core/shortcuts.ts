import path from 'node:path'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { app, dialog } from 'electron'
import fs from 'fs-extra'
import { msg } from './i18n'
import { appIconPath } from './icon'
import { dirs, instanceDir, safeDirName } from './paths'
import { getState, selectAccountForProfile } from './store'
import { emitLog } from './events'
import { launchGame } from './launch'
import type { Profile } from '@shared/types'

const execFileAsync = promisify(execFile)

export interface ShortcutLaunchArgs {
  profileId: string
  accountId?: string
}

/** Parses the arguments written into a shortcut. Returns null for a normal launch. */
export function shortcutLaunchArgs(argv: string[]): ShortcutLaunchArgs | null {
  let profileId: string | undefined
  let accountId: string | undefined
  try {
    for (const arg of argv) {
      if (arg.startsWith('--launch-profile=')) profileId = decodeURIComponent(arg.slice('--launch-profile='.length))
      if (arg.startsWith('--launch-account=')) accountId = decodeURIComponent(arg.slice('--launch-account='.length))
    }
  } catch {
    return null
  }
  return profileId ? { profileId, accountId } : null
}

/** Shortcuts are only useful for a packaged app; LUMEN_SHORTCUT_EXE allows dev testing. */
function launcherExecutable(): string {
  const override = process.env['LUMEN_SHORTCUT_EXE']?.trim()
  if (override) return override
  if (!app.isPackaged) throw new Error(msg('Ярлыки можно создавать только в собранной версии лаунчера'))
  // AppImage mounts its payload at a temporary path; the shortcut must point
  // at the original image file so it survives after the mount is unmounted.
  if (process.platform === 'linux' && process.env['APPIMAGE']) return process.env['APPIMAGE']
  return app.getPath('exe')
}

function shortcutDir(): string {
  if (process.platform === 'win32') {
    return path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Lumen Launcher')
  }
  if (process.platform === 'darwin') return path.join(app.getPath('home'), 'Applications')
  if (process.platform === 'linux') return path.join(app.getPath('home'), '.local', 'share', 'applications')
  return path.join(dirs.root, 'shortcuts')
}

function shortcutExtension(): string {
  if (process.platform === 'win32') return '.lnk'
  if (process.platform === 'darwin') return '.app'
  return '.desktop'
}

function shortcutPath(profile: Profile): string {
  const name = safeDirName(profile.name).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
  return path.join(shortcutDir(), `Lumen ${name} ${profile.id}${shortcutExtension()}`)
}

/** Existing shortcuts for a build, including ones left behind after a rename. */
async function existingShortcuts(profileId: string): Promise<string[]> {
  const directory = shortcutDir()
  if (!(await fs.pathExists(directory))) return []
  const entries = await fs.readdir(directory)
  return entries
    .filter((entry) => entry.includes(profileId) && entry.endsWith(shortcutExtension()))
    .map((entry) => path.join(directory, entry))
}

function launchArguments(profile: Profile): string {
  const state = getState()
  const accountId = state.activeAccountId || state.account.id
  return `--launch-profile=${encodeURIComponent(profile.id)} --launch-account=${encodeURIComponent(accountId)}`
}

function desktopEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')
}

function powershellString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function shellQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function plistString(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function profileIconPng(profile: Profile): Promise<string | undefined> {
  if (!profile.iconFile) return undefined
  const file = path.join(instanceDir(profile.id), profile.iconFile)
  return (await fs.pathExists(file)) ? file : undefined
}

/** Cached Windows icons use a content hash so a changed icon gets a fresh shell icon. */
function shortcutIconId(profileId: string): string {
  return profileId.replace(/[^a-zA-Z0-9-]/g, '_')
}

async function removeCachedIcons(profileId: string): Promise<void> {
  const directory = path.join(dirs.cache, 'shortcuts')
  if (!(await fs.pathExists(directory))) return
  const pattern = new RegExp(`^${shortcutIconId(profileId)}-[0-9a-f]{12}\\.ico$`)
  for (const entry of await fs.readdir(directory)) {
    if (pattern.test(entry)) await fs.remove(path.join(directory, entry))
  }
}

/** Windows shortcuts need .ico files; the instance icon is stored as PNG. */
async function windowsShortcutIcon(profile: Profile): Promise<string | undefined> {
  const png = await profileIconPng(profile)
  if (!png) return undefined
  const hash = crypto.createHash('sha256').update(await fs.readFile(png)).digest('hex').slice(0, 12)
  const directory = path.join(dirs.cache, 'shortcuts')
  const target = path.join(directory, `${shortcutIconId(profile.id)}-${hash}.ico`)
  try {
    await fs.ensureDir(directory)
    await removeCachedIcons(profile.id)
    const script = [
      '$ErrorActionPreference = "Stop"',
      'Add-Type -AssemblyName System.Drawing',
      `$bmp = [System.Drawing.Bitmap]::FromFile(${powershellString(png)})`,
      'try {',
      '  $hicon = $bmp.GetHicon()',
      '  try {',
      '    $icon = [System.Drawing.Icon]::FromHandle($hicon)',
      `    try { $icon.Save(${powershellString(target)}) } finally { $icon.Dispose() }`,
      '  } finally { [System.Runtime.InteropServices.Marshal]::DestroyIcon($hicon) }',
      '} finally { $bmp.Dispose() }'
    ].join('\n')
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])
    return target
  } catch (error) {
    emitLog('warn', `${msg('Не удалось преобразовать иконку ярлыка')}: ${String(error)}`)
    return undefined
  }
}

async function createLinuxShortcut(profile: Profile, target: string, executable: string): Promise<void> {
  const icon = await profileIconPng(profile) ?? appIconPath()
  const lines = [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    `Name=${desktopEscape(profile.name)}`,
    `Comment=${desktopEscape(msg('Запустить сборку без лаунчера'))}`,
    `Exec="${desktopEscape(executable)}" ${launchArguments(profile)}`,
    'Terminal=false',
    'Categories=Game;',
    'StartupNotify=false'
  ]
  if (icon) lines.push(`Icon=${desktopEscape(icon)}`)
  await fs.outputFile(target, `${lines.join('\n')}\n`)
  await fs.chmod(target, 0o755)
}

async function createWindowsShortcut(profile: Profile, target: string, executable: string): Promise<void> {
  const icon = await windowsShortcutIcon(profile)
  // WScript.Shell keeps the shortcut pointing at the real executable, so it
  // follows app updates without regenerating the entry.
  const script = [
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut(${powershellString(target)})`,
    `$s.TargetPath = ${powershellString(executable)}`,
    `$s.Arguments = ${powershellString(launchArguments(profile))}`,
    `$s.WorkingDirectory = ${powershellString(path.dirname(executable))}`,
    `$s.Description = ${powershellString(msg('Запустить сборку без лаунчера'))}`,
    `$s.IconLocation = ${powershellString(icon ? `${icon},0` : `${executable},0`)}`,
    '$s.Save()'
  ].join('; ')
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])
}

async function createMacShortcut(profile: Profile, target: string, executable: string): Promise<void> {
  const contents = path.join(target, 'Contents')
  const script = [
    '#!/bin/sh',
    `exec ${shellQuoted(executable)} ${launchArguments(profile)}`,
    ''
  ].join('\n')
  let iconFile: string | undefined
  const icon = await profileIconPng(profile)
  if (icon) {
    const converted = path.join(contents, 'Resources', 'icon.icns')
    try {
      await fs.ensureDir(path.dirname(converted))
      await execFileAsync('sips', ['-s', 'format', 'icns', '--resampleHeightWidthMax', '512', icon, '--out', converted])
      iconFile = 'icon.icns'
    } catch {
      emitLog('warn', msg('Не удалось преобразовать иконку ярлыка'))
    }
  }
  const plist = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0"><dict>',
    `  <key>CFBundleName</key><string>${plistString(profile.name)}</string>`,
    `  <key>CFBundleDisplayName</key><string>${plistString(profile.name)}</string>`,
    `  <key>CFBundleIdentifier</key><string>com.lumenlauncher.profile.${profile.id.replace(/[^a-zA-Z0-9-]/g, '')}</string>`,
    '  <key>CFBundleExecutable</key><string>launcher</string>',
    '  <key>CFBundlePackageType</key><string>APPL</string>',
    '  <key>CFBundleVersion</key><string>1.0</string>',
    ...(iconFile ? ['  <key>CFBundleIconFile</key><string>icon.icns</string>'] : []),
    '</dict></plist>',
    ''
  ].join('\n')
  await fs.outputFile(path.join(contents, 'MacOS', 'launcher'), script, { mode: 0o755 })
  await fs.outputFile(path.join(contents, 'Info.plist'), plist)
}

/** Creates an application-menu entry for a build and returns its path. */
export async function createProfileShortcut(profileId: string): Promise<string> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const executable = launcherExecutable()
  const target = shortcutPath(profile)
  await fs.ensureDir(path.dirname(target))
  // Replace rather than duplicate: a rename leaves the old name behind, and a
  // changed icon needs the entry rewritten with the new icon location.
  for (const existing of await existingShortcuts(profile.id)) await fs.remove(existing)
  if (process.platform === 'win32') await createWindowsShortcut(profile, target, executable)
  else if (process.platform === 'darwin') await createMacShortcut(profile, target, executable)
  else await createLinuxShortcut(profile, target, executable)
  return target
}

/** Keeps an already created shortcut in sync with its build name and icon. */
export async function refreshProfileShortcut(profileId: string): Promise<void> {
  if ((await existingShortcuts(profileId)).length === 0) return
  try {
    await createProfileShortcut(profileId)
  } catch (error) {
    emitLog('warn', `${msg('Не удалось обновить иконку ярлыка')}: ${String(error)}`)
  }
}

export async function removeProfileShortcut(profileId: string): Promise<void> {
  const targets = await existingShortcuts(profileId)
  for (const target of targets) await fs.remove(target)
  await removeCachedIcons(profileId)
}

/**
 * Starts a build from a shortcut: selects the player who owns it, launches the
 * game silently and reports failures through a native dialog (no window exists).
 */
export async function launchFromShortcut(args: ShortcutLaunchArgs): Promise<boolean> {
  try {
    selectAccountForProfile(args.profileId, args.accountId)
    await launchGame(args.profileId)
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    emitLog('error', message)
    dialog.showErrorBox(msg('Не удалось запустить сборку из ярлыка'), message)
    return false
  }
}
