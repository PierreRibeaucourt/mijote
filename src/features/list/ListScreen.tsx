import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useLiveQuery } from '../../lib/awake'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, CheckCheck, Ellipsis, Eye, EyeOff, ListRestart, ListX, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Empty, Header } from '../../components/Shell'
import { Sheet, SheetAction } from '../../components/Sheet'
import { celebrate } from '../../components/effects'
import { toast } from '../../components/toast'
import { Button, CheckCircle, IconButton, Strike, cx, iconProps } from '../../components/ui'
import { applyOrder, checkAll, clearItems, restoreItems, toggleItem, type FlatRow } from '../../lib/actions'
import { live } from '../../lib/db'
import { buzz, chord, softTick, tick } from '../../lib/feedback'
import { useDock } from '../../lib/hooks'
import { setPref, usePrefs } from '../../lib/prefs'
import { formatAmount } from '../../lib/quantity'
import { goUp } from '../../lib/router'
import { capitalize } from '../../lib/text'
import type { ListItem, Store } from '../../lib/types'
import { AddBar } from './AddBar'
import { ItemSheet } from './ItemSheet'
import { StoreEditor } from './StoreEditor'

type Row = FlatRow & { id: string }

function buildRows(store: Store, items: ListItem[], hideChecked: boolean): Row[] {
  const known = new Set(store.aisles.map((a) => a.id))
  const groups = new Map<string | null, ListItem[]>()
  for (const it of items) {
    if (hideChecked && it.checked) continue
    const k = it.aisleId && known.has(it.aisleId) ? it.aisleId : null
    groups.set(k, [...(groups.get(k) ?? []), it])
  }
  const rows: Row[] = []
  const push = (aisleId: string | null) => {
    const list = groups.get(aisleId)
    if (!list?.length) return
    rows.push({ kind: 'aisle', aisleId, id: `aisle:${aisleId ?? 'none'}` })
    list
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
      .forEach((item) => rows.push({ kind: 'item', item, id: item.id }))
  }
  store.aisles.forEach((a) => push(a.id))
  push(null)
  return rows
}

export function ListScreen({ storeId }: { storeId?: string }) {
  const stores = useLiveQuery(live.stores)
  const prefs = usePrefs()
  const store = stores?.find((s) => s.id === (storeId ?? prefs.lastStoreId)) ?? stores?.[0]
  const items = useLiveQuery(() => (store ? live.items(store.id) : Promise.resolve([] as ListItem[])), [store?.id])

  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState<ListItem | null>(null)
  const [editStore, setEditStore] = useState(false)
  const [flash, setFlash] = useState<Set<string>>(new Set())
  useDock(76)

  useEffect(() => {
    if (store && store.id !== prefs.lastStoreId) setPref('lastStoreId', store.id)
  }, [store, prefs.lastStoreId])

  const total = items?.length ?? 0
  const done = items?.filter((i) => i.checked).length ?? 0

  const onToggle = (item: ListItem, el: HTMLElement | null) => {
    void toggleItem(item)
    if (item.checked) {
      softTick()
      return
    }
    const left = total - done - 1
    if (left === 0) {
      const r = el?.getBoundingClientRect()
      celebrate(r ? r.left + r.width / 2 : undefined, r ? r.top + r.height / 2 : undefined)
      chord()
      buzz([18, 60, 28])
    } else {
      tick(done)
      buzz(10)
    }
  }

  const onAdded = (ids: string[]) => {
    setFlash(new Set(ids))
    setTimeout(() => setFlash(new Set()), 1400)
    requestAnimationFrame(() =>
      setTimeout(() => document.getElementById(`item-${ids[0]}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80),
    )
  }

  const onClear = async (all = false) => {
    if (!store) return
    setMenu(false)
    const removed = await clearItems(store.id, all)
    if (removed.length)
      toast(`${removed.length} article${removed.length > 1 ? 's' : ''} retiré${removed.length > 1 ? 's' : ''}`, {
        label: 'Annuler',
        run: () => void restoreItems(removed),
      })
  }

  const onCheckAll = async (on: boolean) => {
    if (!store) return
    setMenu(false)
    const before = await checkAll(store.id, on)
    if (!before.length) return
    softTick()
    const n = before.length
    toast(`${n} article${n > 1 ? 's' : ''} ${on ? 'coché' : 'décoché'}${n > 1 ? 's' : ''}`, {
      label: 'Annuler',
      run: () => void restoreItems(before),
    })
  }

  if (!stores || !store) return <Header title="Liste" />

  return (
    <div>
      <Header
        leading={
          <IconButton label="Toutes les listes" className="-ml-2" onClick={() => goUp('listes')}>
            <ArrowLeft {...iconProps} />
          </IconButton>
        }
        title={store.name}
        actions={
          <IconButton label="Options de la liste" onClick={() => setMenu(true)}>
            <Ellipsis {...iconProps} />
          </IconButton>
        }
        below={total > 0 ? <Progress done={done} total={total} /> : undefined}
      />

      <main className="mx-auto max-w-3xl pb-[calc(var(--bottom)+var(--dock)+32px)] md:px-4 md:pb-3">
        {total === 0 && (
          <Empty title="Liste vide">Ajoute un article ci-dessous, ou les ingrédients d'une recette.</Empty>
        )}
        {total > 0 && done === total && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center gap-3 px-6 pt-6 pb-2 text-center"
          >
            <div className="font-display text-[22px] font-medium tracking-tight">Courses terminées</div>
            <Button variant="primary" onClick={() => void onClear()}>
              Vider les articles cochés
            </Button>
          </motion.div>
        )}
        {items && (
          <SortableList
            store={store}
            items={items}
            hideChecked={prefs.hideChecked}
            flash={flash}
            onToggle={onToggle}
            onEdit={setEditing}
          />
        )}
      </main>

      <AddBar store={store} items={items ?? []} onAdded={onAdded} />

      <StoreEditor open={editStore} onClose={() => setEditStore(false)} store={store} canDelete={stores.length > 1} />
      <ItemSheet item={editing} items={items ?? []} store={store} onClose={() => setEditing(null)} />

      <Sheet open={menu} onClose={() => setMenu(false)} title={store.name}>
        <SheetAction
          icon={prefs.hideChecked ? <Eye {...iconProps} /> : <EyeOff {...iconProps} />}
          onClick={() => {
            setPref('hideChecked', !prefs.hideChecked)
            setMenu(false)
          }}
        >
          {prefs.hideChecked ? 'Afficher les articles cochés' : 'Cacher les articles cochés'}
        </SheetAction>
        {done < total && (
          <SheetAction icon={<CheckCheck {...iconProps} />} onClick={() => void onCheckAll(true)}>
            Tout cocher
          </SheetAction>
        )}
        {done > 0 && (
          <SheetAction icon={<ListRestart {...iconProps} />} onClick={() => void onCheckAll(false)}>
            Tout décocher
          </SheetAction>
        )}
        <SheetAction icon={<Trash2 {...iconProps} />} onClick={() => void onClear()} detail={done || undefined}>
          Vider les articles cochés
        </SheetAction>
        {total > 0 && (
          <SheetAction icon={<ListX {...iconProps} />} onClick={() => void onClear(true)} detail={total}>
            Vider la liste
          </SheetAction>
        )}
        <SheetAction
          icon={<Pencil {...iconProps} />}
          onClick={() => {
            setMenu(false)
            setEditStore(true)
          }}
        >
          Modifier le magasin et ses rayons
        </SheetAction>
      </Sheet>
    </div>
  )
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pb-3 md:px-8">
      <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-line">
        <motion.div
          className="h-full origin-left rounded-full bg-accent"
          initial={false}
          animate={{ scaleX: total ? done / total : 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        />
      </div>
      <div className="text-[13px] text-ink-3 tabular-nums">
        {done} / {total}
      </div>
    </div>
  )
}

function SortableList({
  store,
  items,
  hideChecked,
  flash,
  onToggle,
  onEdit,
}: {
  store: Store
  items: ListItem[]
  hideChecked: boolean
  flash: Set<string>
  onToggle: (item: ListItem, el: HTMLElement | null) => void
  onEdit: (item: ListItem) => void
}) {
  const computed = useMemo(() => buildRows(store, items, hideChecked), [store, items, hideChecked])
  // Ordre affiché tout de suite après un déplacement, le temps que la base confirme.
  const [optimistic, setOptimistic] = useState<Row[] | null>(null)
  useEffect(() => setOptimistic(null), [items, store])
  const rows = optimistic ?? computed
  const [active, setActive] = useState<string | null>(null)
  const lastDrag = useRef(0)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const aisleName = (id: string | null) => store.aisles.find((a) => a.id === id)?.name ?? 'À classer'

  const onStart = (e: DragStartEvent) => {
    setActive(String(e.active.id))
    buzz(8)
  }

  const onEnd = (e: DragEndEvent) => {
    setActive(null)
    lastDrag.current = Date.now()
    const from = rows.findIndex((r) => r.id === e.active.id)
    let to = rows.findIndex((r) => r.id === e.over?.id)
    if (from < 0) return
    // Appui long sans bouger : on ouvre la fiche de l'article.
    if ((to === from || to < 0) && Math.hypot(e.delta.x, e.delta.y) < 6) {
      const r = rows[from]
      if (r.kind === 'item') onEdit(r.item)
      return
    }
    if (to < 0 || to === from) return
    if (to === 0) to = 1
    const next = arrayMove(rows, from, to)
    setOptimistic(next)
    void applyOrder(next)
  }

  const activeRow = rows.find((r) => r.id === active)

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onStart}
      onDragEnd={onEnd}
      onDragCancel={() => setActive(null)}
    >
      <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
        <div className="pt-1">
          <AnimatePresence initial={false}>
            {rows.map((r) =>
              r.kind === 'aisle' ? (
                <AisleHeader key={r.id} id={r.id} name={aisleName(r.aisleId)} />
              ) : (
                <ItemRow
                  key={r.id}
                  item={r.item}
                  flash={flash.has(r.id)}
                  dimmed={active === r.id}
                  onToggle={(el) => {
                    if (Date.now() - lastDrag.current < 250) return
                    onToggle(r.item, el)
                  }}
                  onEdit={() => onEdit(r.item)}
                />
              ),
            )}
          </AnimatePresence>
        </div>
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {activeRow?.kind === 'item' && (
          <div className="rounded-2xl bg-surface shadow-[0_12px_40px_rgba(40,28,20,0.18)]">
            <RowContent item={activeRow.item} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

function AisleHeader({ id, name }: { id: string; name: string }) {
  const { setNodeRef, transform, transition } = useSortable({ id, disabled: true })
  return (
    <motion.div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="px-4 pt-6 pb-1 text-[12px] font-medium uppercase tracking-[0.09em] text-ink-3 md:px-4"
    >
      {name}
    </motion.div>
  )
}

function RowContent({ item }: { item: ListItem }) {
  const amount = formatAmount(item)
  const detail = [item.note, item.sources?.map((s) => s.title).join(', ')].filter(Boolean).join(' · ')
  return (
    <div className="flex items-center gap-3.5 px-4 py-3">
      <CheckCircle checked={item.checked} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <Strike on={item.checked} className="text-[17px] leading-snug">
            {capitalize(item.name)}
          </Strike>
          {amount && (
            <span className={cx('shrink-0 text-[15px] tabular-nums transition-colors', item.checked ? 'text-ink-3/70' : 'text-ink-3')}>
              {amount}
            </span>
          )}
        </div>
        {detail && <div className="mt-0.5 truncate text-[13px] text-ink-3">{detail}</div>}
      </div>
    </div>
  )
}

function ItemRow({
  item,
  flash,
  dimmed,
  onToggle,
  onEdit,
}: {
  item: ListItem
  flash: boolean
  dimmed: boolean
  onToggle: (el: HTMLElement | null) => void
  onEdit: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: item.id })
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <motion.div
      id={`item-${item.id}`}
      ref={(el) => {
        setNodeRef(el)
        ref.current = el
      }}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: dimmed ? 0.35 : 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.22 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 38 }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      role="checkbox"
      aria-checked={item.checked}
      onClick={() => onToggle(ref.current)}
      onContextMenu={(e) => e.preventDefault()}
      className="no-callout group relative cursor-pointer touch-manipulation overflow-hidden md:rounded-2xl md:hover:bg-surface"
    >
      <motion.div
        className="pointer-events-none absolute inset-0 bg-accent-soft"
        initial={false}
        animate={{ opacity: flash ? 1 : 0 }}
        transition={{ duration: flash ? 0.15 : 1 }}
      />
      <div className="relative flex items-center">
        <div className="min-w-0 flex-1">
          <RowContent item={item} />
        </div>
        <IconButton
          label="Modifier"
          className="mr-2 hidden opacity-0 group-hover:opacity-100 md:grid"
          onClick={(e) => {
            e.stopPropagation()
            onEdit()
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Pencil size={17} strokeWidth={1.75} />
        </IconButton>
      </div>
    </motion.div>
  )
}
