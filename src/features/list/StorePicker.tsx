import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Sheet, SheetAction } from '../../components/Sheet'
import { Input, iconProps } from '../../components/ui'
import { createStore } from '../../lib/actions'
import { live } from '../../lib/db'
import { setPref } from '../../lib/prefs'
import type { Store } from '../../lib/types'

export function StorePicker({
  open,
  onClose,
  stores,
  current,
  onEdit,
}: {
  open: boolean
  onClose: () => void
  stores: Store[]
  current: Store
  onEdit: () => void
}) {
  const items = useLiveQuery(live.allItems, [], [])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const pick = (id: string) => {
    setPref('lastStoreId', id)
    onClose()
  }

  const create = async () => {
    if (!name.trim()) return
    const s = await createStore(name)
    setName('')
    setAdding(false)
    pick(s.id)
  }

  return (
    <Sheet open={open} onClose={onClose} title="Magasins">
      {stores.map((s) => {
        const left = items.filter((i) => i.storeId === s.id && !i.checked).length
        return (
          <SheetAction
            key={s.id}
            onClick={() => pick(s.id)}
            icon={<Check {...iconProps} className={s.id === current.id ? 'text-accent' : 'opacity-0'} />}
            detail={left ? `${left} à acheter` : undefined}
          >
            {s.name}
          </SheetAction>
        )
      })}
      <div className="my-2 h-px bg-line" />
      {adding ? (
        <form
          className="flex gap-2 py-2"
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du magasin" />
        </form>
      ) : (
        <SheetAction icon={<Plus {...iconProps} />} onClick={() => setAdding(true)}>
          Nouveau magasin
        </SheetAction>
      )}
      <SheetAction icon={<Pencil {...iconProps} />} onClick={onEdit}>
        Modifier « {current.name} »
      </SheetAction>
    </Sheet>
  )
}
