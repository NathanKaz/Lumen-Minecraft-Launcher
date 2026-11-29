import { useEffect, useState } from 'react'
import { Layers, Search, Upload } from 'lucide-react'
import { api } from '../lib/api'
import { t } from '../lib/i18n'
import { CatalogPanel } from './CatalogPanel'
import { PackList } from './PackList'
import { Button, Spinner } from './ui'
import type { PackInfo } from '@shared/types'

/** Resource-pack catalog and installed packs for the opened instance. */
export function InstanceResourcePacks({ profileId }: { profileId: string }): JSX.Element {
  const [view, setView] = useState<'catalog' | 'installed'>('catalog')
  const [packs, setPacks] = useState<PackInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      setPacks(await api.listPacks(profileId, 'resource'))
    } catch {
      setPacks([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [profileId, view])

  const toggle = async (pack: PackInfo, enabled: boolean) => {
    setPacks((current) => current.map((entry) =>
      entry.fileName === pack.fileName ? { ...entry, enabled } : entry
    ))
    try {
      await api.togglePack(profileId, 'resource', pack.fileName, enabled)
    } catch {
      await load()
    }
  }

  const remove = async (pack: PackInfo) => {
    setBusy(true)
    try {
      await api.deletePack(profileId, 'resource', pack.fileName)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const addLocal = async () => {
    setBusy(true)
    try {
      await api.installPack(profileId, 'resource')
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1">
          <button
            onClick={() => setView('catalog')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              view === 'catalog' ? 'bg-mint-400/10 text-mint-300' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Search size={14} /> {t('Каталог')}
          </button>
          <button
            onClick={() => setView('installed')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              view === 'installed' ? 'bg-mint-400/10 text-mint-300' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Layers size={14} /> {t('Установленные')}
            {packs.length > 0 && <span className="rounded-full bg-white/[0.06] px-1.5 text-[10px]">{packs.length}</span>}
          </button>
        </div>
        {view === 'installed' && (
          <Button onClick={() => void addLocal()} disabled={busy}>
            {busy ? <Spinner size={14} /> : <Upload size={15} />} {t('Добавить')}
          </Button>
        )}
      </div>

      {view === 'catalog' ? (
        <div className="panel p-5">
          <CatalogPanel
            key={profileId}
            kind="resourcepack"
            profileId={profileId}
            onInstalled={() => void load()}
          />
        </div>
      ) : (
        <PackList
          profileId={profileId}
          kind="resource"
          packs={packs}
          loading={loading}
          busy={busy}
          onChange={setPacks}
          onReload={load}
          onToggle={toggle}
          onRemove={remove}
        />
      )}
    </div>
  )
}
