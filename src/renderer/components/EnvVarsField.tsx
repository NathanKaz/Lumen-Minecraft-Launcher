import { useEffect, useRef, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { invalidEnvVarLines } from '@shared/envVars'
import { t } from '../lib/i18n'
import { Tooltip } from './Tooltip'

/** Editable `KEY=VALUE` list shared by global settings and instance settings. */
export function EnvVarsField({
  value, onChange, instance = false
}: {
  value?: string
  onChange: (value: string) => void
  instance?: boolean
}): JSX.Element {
  // Settings are saved asynchronously: keep the draft while typing so a stale
  // refresh cannot overwrite it, and only sync values changed elsewhere.
  const [draft, setDraft] = useState(value ?? '')
  const lastEmitted = useRef(value ?? '')
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value ?? ''
      setDraft(value ?? '')
    }
  }, [value])

  const invalidCount = invalidEnvVarLines(draft).length
  return (
    <div>
      <label className="label flex items-center gap-1.5">
        {t('Переменные окружения')}
        <Tooltip content={t(instance
          ? 'Переменные этой сборки перекрывают глобальные с тем же именем. Одна переменная на строку в формате КЛЮЧ=ЗНАЧЕНИЕ; строки, начинающиеся с #, игнорируются. Значения поддерживают подстановки лаунчера, например каталог игры.'
          : 'Одна переменная на строку в формате КЛЮЧ=ЗНАЧЕНИЕ. Переменные сборки перекрывают глобальные с тем же именем; строки, начинающиеся с #, игнорируются. Значения поддерживают подстановки лаунчера, например каталог игры.'
        )}>
          <HelpCircle size={13} className="text-slate-600" />
        </Tooltip>
      </label>
      <textarea
        className="input min-h-[72px] resize-y py-2 font-mono text-xs"
        placeholder={t('Например: MY_VAR=значение')}
        value={draft}
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value
          lastEmitted.current = next
          setDraft(next)
          onChange(next)
        }}
      />
      <p className="mt-1 text-[10px] text-slate-500">
        {t(instance
          ? 'Дополнительные переменные окружения для этой сборки.'
          : 'Применяется ко всем сборкам, у которых нет своего значения.'
        )}
      </p>
      {invalidCount > 0 && (
        <p className="mt-1 text-[10px] text-amber-300/80">
          {t('Некорректные строки будут проигнорированы: {count}', { count: invalidCount })}
        </p>
      )}
    </div>
  )
}
