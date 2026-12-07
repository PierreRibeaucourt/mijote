import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { Button, IconButton, Input, Label, iconProps } from '../../components/ui'
import { deleteStore, newAisle, saveStore } from '../../lib/actions'
import { setPref } from '../../lib/prefs'
import { goUp } from '../../lib/router'
import type { Aisle, Store } from '../../lib/types'

/** Nom du magasin et rayons, dans l'ordre du parcours. */
export function StoreEditor({
  open,
  onClose,
  store,
  canDelete,
}: {
  open: boolean
  onClose: () => void
  store: Store
  canDelete: boolean
}) {
  const [name, setName] = useState(store.name)
  const [aisles, setAisles] = useState<Aisle[]>(store.aisles)
  const [newName, setNewName] = useState('')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (open) {
      setName(store.name)
      setAisles(store.aisles)
      setConfirm(false)
    }
  }, [open, store])

  const commit = (next: Aisle[]) => {
    setAisles(next)
    void saveStore(store, { aisles: next })
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = aisles.findIndex((a) => a.id === e.active.id)
    const to = aisles.findIndex((a) => a.id === e.over!.id)
    commit(arrayMove(aisles, from, to))
  }

  const close = () => {
    if (name.trim() && name.trim() !== store.name) void saveStore(store, { name: name.trim(), aisles })
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} title="Magasin">
      <div className="flex flex-col gap-5 pt-1">
        <div>
          <Label>Nom</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && saveStore(store, { name: name.trim(), aisles })} />
        </div>
        <div>
          <Label>Rayons, dans l'ordre de ton parcours</Label>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
            <SortableContext items={aisles.map((a) => a.id)} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col">
                {aisles.map((a) => (
                  <AisleRow
                    key={a.id}
                    aisle={a}
                    onRename={(n) => commit(aisles.map((x) => (x.id === a.id ? { ...x, name: n } : x)))}
                    onRemove={() => commit(aisles.filter((x) => x.id !== a.id))}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <form
            className="mt-2 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!newName.trim()) return
              commit([...aisles, newAisle(newName)])
              setNewName('')
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nouveau rayon" />
            <IconButton label="Ajouter le rayon" type="submit" disabled={!newName.trim()}>
              <Plus {...iconProps} />
            </IconButton>
          </form>
        </div>
        {canDelete && (
          <div className="border-t border-line pt-4">
            {confirm ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex-1 text-[15px] text-ink-2">Supprimer ce magasin et sa liste ?</span>
                <Button variant="ghost" onClick={() => setConfirm(false)}>
                  Annuler
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    void deleteStore(store)
                    setPref('lastStoreId', undefined)
                    onClose()
                    // Supprimé depuis sa propre liste : on revient à toutes les listes.
                    if (!location.hash.startsWith('#/reglages')) goUp('listes')
                  }}
                >
                  Supprimer
                </Button>
              </div>
            ) : (
              <Button variant="danger" icon={<Trash2 {...iconProps} />} onClick={() => setConfirm(true)}>
                Supprimer ce magasin
              </Button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}

function AisleRow({ aisle, onRename, onRemove }: { aisle: Aisle; onRename: (n: string) => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: aisle.id })
  const [value, setValue] = useState(aisle.name)
  useEffect(() => setValue(aisle.name), [aisle.name])
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex items-center gap-1 rounded-2xl bg-surface ${isDragging ? 'relative z-10 shadow-lg' : ''}`}
    >
      <button
        type="button"
        aria-label="Déplacer"
        className="grid size-10 shrink-0 cursor-grab touch-none place-items-center text-ink-3"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={18} strokeWidth={1.75} />
      </button>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => value.trim() && value !== aisle.name && onRename(value.trim())}
        className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
      />
      <IconButton label="Supprimer le rayon" onClick={onRemove}>
        <X size={18} strokeWidth={1.75} />
      </IconButton>
    </div>
  )
}
