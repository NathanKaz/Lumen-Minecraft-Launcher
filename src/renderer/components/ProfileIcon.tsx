import { useEffect, useState } from 'react'
import { Gamepad2, Layers3 } from 'lucide-react'
import { api } from '../lib/api'
import { normalizeIcon } from '@shared/icons'
import type { Profile } from '@shared/types'

const iconCache = new Map<string, string>()

/** Renders an uploaded image or a custom icon strictly as text; markup is never injected. */
export function ProfileIcon({ profile, className = 'h-11 w-11 text-xl' }: { profile: Profile; className?: string }): JSX.Element {
  const [imageUrl, setImageUrl] = useState<string | undefined>(
    () => profile.iconFile ? iconCache.get(profile.id) : undefined
  )

  useEffect(() => {
    let cancelled = false
    setImageUrl(undefined)
    if (!profile.iconFile) {
      iconCache.delete(profile.id)
      return () => { cancelled = true }
    }
    const cached = iconCache.get(profile.id)
    if (cached) {
      setImageUrl(cached)
      return () => { cancelled = true }
    }
    void api.getProfileIcon(profile.id).then((url) => {
      if (!url || cancelled) return
      iconCache.set(profile.id, url)
      setImageUrl(url)
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [profile.id, profile.iconFile])

  const icon = normalizeIcon(profile.icon)
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-iris-500/25 to-mint-500/20 text-iris-400 ${className}`} title={profile.name}>
      {imageUrl ? (
        <img src={imageUrl} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : icon ? (
        <span className="max-w-full truncate px-1 leading-none" title={icon}>{icon}</span>
      ) : profile.modpack ? (
        <Layers3 className="h-1/2 w-1/2" />
      ) : (
        <Gamepad2 className="h-1/2 w-1/2" />
      )}
    </div>
  )
}
