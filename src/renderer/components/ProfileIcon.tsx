import { Gamepad2, Layers3 } from 'lucide-react'
import { normalizeIcon } from '@shared/icons'
import type { Profile } from '@shared/types'

/** Renders a custom icon strictly as text; markup is never injected. */
export function ProfileIcon({ profile, className = 'h-11 w-11 text-xl' }: { profile: Profile; className?: string }): JSX.Element {
  const icon = normalizeIcon(profile.icon)
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-iris-500/25 to-mint-500/20 text-iris-400 ${className}`}>
      {icon ? (
        <span className="max-w-full truncate px-1 leading-none" title={icon}>{icon}</span>
      ) : profile.modpack ? (
        <Layers3 className="h-1/2 w-1/2" />
      ) : (
        <Gamepad2 className="h-1/2 w-1/2" />
      )}
    </div>
  )
}
