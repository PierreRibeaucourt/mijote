import { arrayMove } from '@dnd-kit/sortable'
import { useLiveQuery } from '../../lib/awake'
import { ArrowLeft, ChevronRight, Download, LogOut, Plus, RefreshCw, Upload, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Header, useSyncStatus } from '../../components/Shell'
import { SortableRows } from '../../components/SortableRows'
import { toast } from '../../components/toast'
import { Button, IconButton, Input, Toggle, iconProps } from '../../components/ui'
import { createStore, reorderStores } from '../../lib/actions'
import { put } from '../../lib/data'
import { coll, live } from '../../lib/db'
import { isAndroid, isStandalone, promptInstall, useInstall } from '../../lib/install'
import { addToPantry, removeFromPantry } from '../../lib/pantry'
import { setPref, usePrefs } from '../../lib/prefs'
import { goBack, navigate } from '../../lib/router'
import { signOut, syncAvailable, useAuth } from '../../lib/session'
import { resyncAll, syncState } from '../../lib/sync'
import { COLLECTIONS, type Collection, type Store } from '../../lib/types'
import { StoreEditor } from '../list/StoreEditor'
import { LegacyImport } from './LegacyImport'
import { Instruction } from '../recipes/ImportScreen'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-6 first:border-t-0">
      <h2 className="mb-3 font-display text-[20px] font-medium tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

function Row({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-4 py-1.5">
      <div className="min-w-0 flex-1 text-[16px]">{children}</div>
      {end}
    </div>
  )
}

const SYNC_TEXT = {
  off: 'Synchro arrêtée',
  idle: 'À jour',
  syncing: 'Synchronisation…',
  offline: 'Hors ligne : les changements partiront au retour du réseau',
  error: 'La synchro a échoué, nouvel essai bientôt',
}

export function SettingsScreen() {
  const auth = useAuth()
  const sync = useSyncStatus()
  const prefs = usePrefs()
  const install = useInstall()
  const stores = useLiveQuery(live.stores, [], [])
  const [editing, setEditing] = useState<Store | null>(null)
  const [confirmOut, setConfirmOut] = useState(false)
  const [newStore, setNewStore] = useState('')
  const pantry = useLiveQuery(live.pantry, [], [])
  const [newPantry, setNewPantry] = useState('')
  const file = useRef<HTMLInputElement>(null)

  const exportData = async () => {
    const data: Record<string, unknown> = { app: 'mijote', version: 1, exportedAt: new Date().toISOString() }
    for (const c of COLLECTIONS) data[c] = await coll(c).filter((r) => !r.deleted).toArray()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `mijote-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text())
      if (data.app !== 'mijote') throw new Error()
      let n = 0
      for (const c of COLLECTIONS) {
        const rows = (data[c] ?? []) as never[]
        await put(c as Collection, ...rows)
        n += rows.length
      }
      toast(`${n} éléments importés`)
    } catch {
      toast("Ce fichier n'est pas une sauvegarde Mijote")
    }
  }

  return (
    <div>
      <Header
        title="Réglages"
        settings={false}
        leading={
          <IconButton label="Retour" className="-ml-2 md:hidden" onClick={() => goBack('liste')}>
            <ArrowLeft {...iconProps} />
          </IconButton>
        }
      />
      <main className="mx-auto max-w-2xl px-5 pb-[calc(var(--bottom)+40px)] md:px-8">
        <Section title="Compte">
          {auth.status === 'signedIn' ? (
            <>
              <Row>
                <div className="text-ink-2">Connecté avec</div>
                <div className="truncate">{auth.email}</div>
              </Row>
              <Row
                end={
                  <Button variant="ghost" icon={<RefreshCw size={17} strokeWidth={1.75} />} onClick={() => void resyncAll()}>
                    Resynchroniser
                  </Button>
                }
              >
                <div className="text-ink-2">{SYNC_TEXT[sync]}</div>
                {sync === 'error' && <div className="text-[13px] text-ink-3">{syncState.error()}</div>}
              </Row>
              <LegacyImport email={auth.email} />
              {confirmOut ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="flex-1 text-[15px] text-ink-2">Tes données resteront dans ton compte, pas sur cet appareil.</span>
                  <Button variant="ghost" onClick={() => setConfirmOut(false)}>
                    Annuler
                  </Button>
                  <Button variant="primary" onClick={() => void signOut()}>
                    Se déconnecter
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" className="-ml-4" icon={<LogOut {...iconProps} />} onClick={() => setConfirmOut(true)}>
                  Se déconnecter
                </Button>
              )}
            </>
          ) : (
            <>
              <p className="text-[15px] leading-relaxed text-ink-2">
                {syncAvailable
                  ? 'Tes données sont seulement sur cet appareil. Avec un compte, elles sont aussi sur ton téléphone et ton ordinateur.'
                  : "La synchronisation n'est pas encore configurée : tes données restent sur cet appareil."}
              </p>
              {syncAvailable && (
                <Button variant="primary" className="mt-4" onClick={() => navigate('compte')}>
                  Créer un compte ou se connecter
                </Button>
              )}
            </>
          )}
        </Section>

        <Section title="Magasins">
          <SortableRows items={stores} onMove={(a, b) => void reorderStores(arrayMove(stores, a, b))}>
            {(s) => (
              <button type="button" onClick={() => setEditing(s)} className="flex h-12 w-full items-center gap-3 text-left text-[16px]">
                <span className="flex-1 truncate">{s.name}</span>
                <span className="text-[14px] text-ink-3">{s.aisles.length} rayons</span>
                <ChevronRight size={18} strokeWidth={1.75} className="text-ink-3" />
              </button>
            )}
          </SortableRows>
          <form
            className="mt-2 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!newStore.trim()) return
              await createStore(newStore)
              setNewStore('')
            }}
          >
            <Input value={newStore} onChange={(e) => setNewStore(e.target.value)} placeholder="Nouveau magasin" />
            <Button type="submit" disabled={!newStore.trim()} icon={<Plus size={17} />}>
              Ajouter
            </Button>
          </form>
        </Section>

        <Section title="Toujours à la maison">
          <p className="mb-4 text-[15px] leading-relaxed text-ink-2">
            Quand tu ajoutes une recette aux courses, ces produits ne sont pas cochés d’office. Tu peux toujours les cocher.
          </p>
          <div className="flex flex-wrap gap-2">
            {pantry.map((p) => (
              <span key={p.id} className="inline-flex h-9 items-center gap-0.5 rounded-full bg-sunken pr-1 pl-3.5 text-[15px]">
                {p.name}
                <button
                  type="button"
                  aria-label={`Retirer ${p.name}`}
                  className="grid size-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-line hover:text-ink"
                  onClick={async () => {
                    await removeFromPantry(p)
                    toast(`${p.name} retiré`, { label: 'Annuler', run: () => void addToPantry(p.name) })
                  }}
                >
                  <X size={15} strokeWidth={2} />
                </button>
              </span>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!newPantry.trim()) return
              await addToPantry(newPantry)
              setNewPantry('')
            }}
          >
            <Input value={newPantry} onChange={(e) => setNewPantry(e.target.value)} placeholder="Ajouter un produit" />
            <Button type="submit" disabled={!newPantry.trim()} icon={<Plus size={17} />}>
              Ajouter
            </Button>
          </form>
        </Section>

        <Section title="Sons et vibrations">
          <Row end={<Toggle label="Sons" on={prefs.sound} onChange={(v) => setPref('sound', v)} />}>Sons</Row>
          <Row end={<Toggle label="Vibrations" on={prefs.vibration} onChange={(v) => setPref('vibration', v)} />}>Vibrations</Row>
        </Section>

        <Section title="Importer depuis Claude">
          <Instruction />
        </Section>

        <Section title="Application">
          {isStandalone() ? (
            <p className="text-[15px] text-ink-2">Mijote est installée sur cet appareil.</p>
          ) : install.canPrompt ? (
            <Button variant="primary" onClick={() => void promptInstall()}>
              Installer Mijote
            </Button>
          ) : (
            <p className="text-[15px] leading-relaxed text-ink-2">
              {isAndroid()
                ? 'Pour installer Mijote : menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
                : 'Sur ordinateur, Chrome et Edge proposent l’installation dans la barre d’adresse.'}
            </p>
          )}
        </Section>

        <Section title="Sauvegarde">
          <p className="mb-3 text-[15px] text-ink-2">Un fichier avec toutes tes recettes, listes et repas.</p>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Download size={17} strokeWidth={1.75} />} onClick={() => void exportData()}>
              Exporter
            </Button>
            <Button icon={<Upload size={17} strokeWidth={1.75} />} onClick={() => file.current?.click()}>
              Importer
            </Button>
            <input
              ref={file}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void importData(f)
              }}
            />
          </div>
        </Section>
        <p className="pt-2 text-center text-[13px] text-ink-3">Mijote {__APP_VERSION__}</p>
      </main>
      {editing && (
        <StoreEditor
          open={!!editing}
          onClose={() => setEditing(null)}
          store={stores.find((s) => s.id === editing.id) ?? editing}
          canDelete={stores.length > 1}
        />
      )}
    </div>
  )
}
