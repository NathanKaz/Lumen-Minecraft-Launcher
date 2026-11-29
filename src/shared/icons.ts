/** Curated emoji/text icons for instances. No URLs, HTML or SVG are accepted. */
export const PROFILE_ICONS = [
  '🎮', '⛏️', '🗡️', '🛡️', '🏰', '🌍', '🌳', '🔥', '💎', '⚡',
  '🚀', '🐉', '🧙', '🧝', '👾', '🎯', '🏆', '⭐', '❤️', '☠️',
  '🌊', '🌈', '🍀', '🎲', '🧩', '📦', '🛠️', '🔮', '🕹️', '🐎'
] as const

/** Keeps icons plain text: markup is stripped and the result stays short. */
export function normalizeIcon(value: string | undefined): string | undefined {
  if (!value) return undefined
  const clean = Array.from(value.trim().replace(/[<>]/g, '')).slice(0, 24).join('')
  return clean || undefined
}
