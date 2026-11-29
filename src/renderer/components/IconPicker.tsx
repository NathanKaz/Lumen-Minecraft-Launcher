import { useEffect, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { PROFILE_ICONS, normalizeIcon } from '@shared/icons'
import type { Profile } from '@shared/types'
import { api } from '../lib/api'
import { t } from '../lib/i18n'
import { useLauncher } from '../store'
import { Button, Spinner } from './ui'
import { ProfileIcon } from './ProfileIcon'

/** Text/emoji grid plus an optional image file; the image overrides the text. */
export function IconPicker({ profile, onChange }: {
  profile: Profile
  onChange: (profile: Profile) => void
}): JSX.Element {
  const { state, refresh, pushToast } = useLauncher()
  const [custom, setCustom] = useState(profile.icon ?? '')
  const [busy, setBusy] = useState(false)
  const current = normalizeIcon(profile.icon)
  const persisted = Boolean(state?.profiles.some((entry) => entry.id === profile.id))

  useEffect(() => { setCustom(profile.icon ?? '') }, [profile.icon])

  const set = (icon: string) => {
    const next = normalizeIcon(icon)
    setCustom(next ?? '')
    onChange({ ...profile, icon: next })
  }

  const importFile = async () => {
    setBusy(true)
    try {
      const next = await api.importProfileIcon(profile.id)
      const updated = next.profiles.find((entry) => entry.id === profile.id)
      if (updated) onChange(updated)
      await refresh()
      pushToast('success', t('Иконка загружена'))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const clearFile = async () => {
    setBusy(true)
    try {
      const next = await api.clearProfileIcon(profile.id)
      const updated = next.profiles.find((entry) => entry.id === profile.id)
      if (updated) onChange(updated)
      await refresh()
      pushToast('success', t('Файл иконки удалён'))
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
        <ProfileIcon profile={profile} className="h-10 w-10 text-base" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void importFile()} disabled={!persisted || busy} title={persisted ? undefined : t('Сначала сохраните сборку, чтобы добавить иконку из файла')}>
              {busy ? <Spinner size={13} /> : <ImagePlus size={14} />} {t('Загрузить файл')}
            </Button>
            {profile.iconFile && (
              <Button onClick={() => void clearFile()} disabled={busy}>
                <Trash2 size={14} /> {t('Удалить файл иконки')}
              </Button>
            )}
          </div>
          <p className="mt-1 text-[10px] text-slate-600">
            {profile.iconFile ? t('Файловая иконка заменяет текстовую.') : t('Файл заменяет текстовую иконку. PNG, JPG, WebP или GIF, до 10 МБ.')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-10 gap-1.5">
        {PROFILE_ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            onClick={() => set(current === icon ? '' : icon)}
            className={`flex h-8 items-center justify-center rounded-lg border text-base transition ${
              current === icon
                ? 'border-mint-400/50 bg-mint-400/10'
                : 'border-white/[0.06] bg-white/[0.02] hover:border-white/20'
            }`}
          >
            {icon}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input min-w-[140px] flex-1"
          placeholder={t('Своя иконка (текст или emoji)')}
          value={custom}
          onChange={(event) => set(event.target.value)}
        />
        {current && (
          <button type="button" className="btn btn-ghost px-3" onClick={() => set('')}>
            {t('Сбросить')}
          </button>
        )}
      </div>
      <p className="text-[10px] text-slate-600">{t('До 24 символов. HTML не поддерживается.')}</p>
    </div>
  )
}
