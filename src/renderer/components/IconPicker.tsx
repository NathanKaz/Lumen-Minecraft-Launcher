import { useEffect, useState } from 'react'
import { PROFILE_ICONS, normalizeIcon } from '@shared/icons'
import { t } from '../lib/i18n'

/** Emoji grid plus free text input. Values are plain strings only. */
export function IconPicker({ value, onChange }: { value?: string; onChange: (icon?: string) => void }): JSX.Element {
  const [custom, setCustom] = useState(value ?? '')
  const current = normalizeIcon(value)

  useEffect(() => { setCustom(value ?? '') }, [value])

  const set = (icon: string) => {
    const next = normalizeIcon(icon)
    setCustom(next ?? '')
    onChange(next)
  }

  return (
    <div className="space-y-2">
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
      <p className="text-[10px] text-slate-600">{t('До 24 символов. HTML и картинки не поддерживаются.')}</p>
    </div>
  )
}
