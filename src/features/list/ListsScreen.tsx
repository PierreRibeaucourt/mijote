import { useLiveQuery } from 'dexie-react-hooks'
import { motion } from 'motion/react'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Header } from '../../components/Shell'
import { Button, Input } from '../../components/ui'
import { createStore } from '../../lib/actions'
import { live } from '../../lib/db'
import { navigate } from '../../lib/router'
import { capitalize } from '../../lib/text'
import type { ListItem, Store } from '../../lib/types'

/** Toutes les listes de courses, une par magasin. */
export function ListsScreen() {
  const stores = useLiveQuery(live.stores)
  const items = useLiveQuery(live.allItems, [], [])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const create = async () => {
    const n = name.trim()
    if (!n) return setAdding(false)
    const s = await createStore(n)
    setName('')
    setAdding(false)
    navigate(`liste/${s.id}`)
  }

  return (
    <div>
      <Header title="Listes" />
      <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(var(--bottom)+32px)] md:px-8">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
          {(stores ?? []).map((s, i) => (
            <ListCard key={s.id} store={s} items={items.filter((it) => it.storeId === s.id)} index={i} />
          ))}
        </div>
        <div className="mt-4">
          {adding ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void create()
              }}
            >
              <Input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => !name.trim() && setAdding(false)}
                onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
                enterKeyHint="done"
                placeholder="Nom du magasin"
              />
            </form>
          ) : (
            <Button variant="ghost" className="-ml-1" icon={<Plus size={17} strokeWidth={1.75} />} onClick={() => setAdding(true)}>
              Nouvelle liste
            </Button>
          )}
        </div>
      </main>
    </div>
  )
}

const lowerFirst = (s: string) => (s ? s[0].toLocaleLowerCase('fr') + s.slice(1) : s)

function ListCard({ store, items, index }: { store: Store; items: ListItem[]; index: number }) {
  const left = items.filter((i) => !i.checked).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  const preview = left
    .slice(0, 8)
    .map((i, n) => (n ? lowerFirst(i.name) : capitalize(i.name)))
    .join(', ')
  return (
    <motion.button
      type="button"
      onClick={() => navigate(`liste/${store.id}`)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 12) * 0.03, type: 'spring', stiffness: 380, damping: 32 }}
      whileTap={{ scale: 0.98 }}
      className="block w-full min-w-0 rounded-3xl bg-surface px-5 pt-4 pb-[18px] text-left"
    >
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate font-display text-[20px] font-medium tracking-tight">{store.name}</span>
        {left.length > 0 && <span className="text-[15px] text-ink-3 tabular-nums">{left.length}</span>}
      </div>
      <div className="mt-1 truncate text-[14px] text-ink-3">{left.length ? preview : 'Rien à acheter'}</div>
    </motion.button>
  )
}
