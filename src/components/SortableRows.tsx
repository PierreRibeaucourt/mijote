import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './ui'

/** Liste réordonnable avec une poignée à gauche de chaque ligne (éditeur, réglages). */
export function SortableRows<T extends { id: string }>({
  items,
  onMove,
  children,
}: {
  items: T[]
  onMove: (from: number, to: number) => void
  children: (item: T, index: number) => ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    onMove(
      items.findIndex((i) => i.id === e.active.id),
      items.findIndex((i) => i.id === e.over!.id),
    )
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        {items.map((item, i) => (
          <Row key={item.id} id={item.id}>
            {children(item, i)}
          </Row>
        ))}
      </SortableContext>
    </DndContext>
  )
}

function Row({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx('flex items-start gap-1 rounded-2xl bg-bg', isDragging && 'relative z-10 shadow-lg')}
    >
      <button
        type="button"
        aria-label="Déplacer"
        className="mt-1.5 grid size-9 shrink-0 cursor-grab touch-none place-items-center text-ink-3"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={17} strokeWidth={1.75} />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
