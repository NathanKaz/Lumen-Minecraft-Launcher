import { t } from '../lib/i18n'
import { GlobalResourcePacks } from '../components/GlobalResourcePacks'
import { SectionHeader } from '../components/ui'

/** Global page for resource packs shared by every instance. */
export function GlobalPacks(): JSX.Element {
  return (
    <div className="mx-auto max-w-[1060px]">
      <SectionHeader
        title={t('Общие ресурспаки')}
        subtitle={t('Ресурспаки, которые автоматически применяются во всех сборках. Для каждой сборки можно задать исключение.')}
      />
      <GlobalResourcePacks />
    </div>
  )
}
