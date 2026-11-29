/** Curated emoji/text icons for instances. No URLs, HTML or SVG are accepted. */
export const PROFILE_ICONS = [
  '🎮', '⛏️', '🗡️', '🛡️', '🏰', '🌍', '🌳', '🔥', '💎', '⚡',
  '🚀', '🐉', '🧙', '🧝', '👾', '🎯', '🏆', '⭐', '❤️', '☠️',
  '🌊', '🌈', '🍀', '🎲', '🧩', '📦', '🛠️', '🔮', '🕹️', '🐎'
] as const

/** Fixed name of the optional image icon stored in the instance folder. */
export const PROFILE_ICON_FILE = 'icon.png'

/** Only the fixed sidecar name is accepted; arbitrary paths are never trusted. */
export function normalizeIconFile(value: unknown): string | undefined {
  return value === PROFILE_ICON_FILE ? PROFILE_ICON_FILE : undefined
}

/** Keeps icons plain text: markup is stripped and the result stays short. */
export function normalizeIcon(value: string | undefined): string | undefined {
  if (!value) return undefined
  const clean = Array.from(value.trim().replace(/[<>]/g, '')).slice(0, 24).join('')
  return clean || undefined
}
