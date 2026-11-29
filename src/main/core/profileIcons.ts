import path from 'node:path'
import fs from 'fs-extra'
import { dialog, nativeImage } from 'electron'
import { msg } from './i18n'
import { instanceDir } from './paths'
import { getState, updateProfile } from './store'
import { refreshProfileShortcut } from './shortcuts'
import { PROFILE_ICON_FILE } from '@shared/icons'
import type { AppState } from '@shared/types'

const MAX_SOURCE_BYTES = 10 * 1024 * 1024
const MAX_STORED_BYTES = 512 * 1024
const ICON_SIZE = 128

function iconPath(profileId: string): string {
  return path.join(instanceDir(profileId), PROFILE_ICON_FILE)
}

/** Opens a native picker, normalizes the image and stores it beside the instance. */
export async function importProfileIcon(profileId: string): Promise<AppState> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  const result = await dialog.showOpenDialog({
    title: msg('Выберите иконку сборки'),
    filters: [
      { name: msg('Изображения'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: msg('Все файлы'), extensions: ['*'] }
    ],
    properties: ['openFile']
  })
  if (result.canceled || !result.filePaths[0]) return getState()

  const source = result.filePaths[0]
  const stat = await fs.stat(source).catch(() => null)
  if (!stat?.isFile()) throw new Error(msg('Файл иконки не найден'))
  if (stat.size > MAX_SOURCE_BYTES) throw new Error(msg('Файл иконки слишком большой (максимум 10 МБ)'))

  const image = nativeImage.createFromBuffer(await fs.readFile(source))
  if (image.isEmpty()) throw new Error(msg('Не удалось прочитать изображение'))
  const size = image.getSize()
  const scale = Math.min(ICON_SIZE / size.width, ICON_SIZE / size.height, 1)
  const resized = scale < 1
    ? image.resize({ width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) })
    : image
  const png = resized.toPNG()
  if (png.length > MAX_STORED_BYTES) throw new Error(msg('Иконка слишком большая после обработки'))

  await fs.outputFile(iconPath(profileId), png)
  const next = updateProfile(profileId, { iconFile: PROFILE_ICON_FILE, icon: undefined })
  void refreshProfileShortcut(profileId)
  return next
}

export async function clearProfileIcon(profileId: string): Promise<AppState> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile) throw new Error(msg('Сборка не найдена'))
  await fs.remove(iconPath(profileId))
  const next = updateProfile(profileId, { iconFile: undefined })
  void refreshProfileShortcut(profileId)
  return next
}

/** Inline data URL, matching how skins, screenshots and world icons are rendered. */
export async function getProfileIcon(profileId: string): Promise<string | undefined> {
  const profile = getState().profiles.find((entry) => entry.id === profileId)
  if (!profile?.iconFile) return undefined
  const stat = await fs.stat(iconPath(profileId)).catch(() => null)
  if (!stat?.isFile() || stat.size > MAX_STORED_BYTES) return undefined
  const buffer = await fs.readFile(iconPath(profileId))
  return `data:image/png;base64,${buffer.toString('base64')}`
}
