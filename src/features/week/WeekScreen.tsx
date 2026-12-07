import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Plus, ShoppingBasket } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Header } from '../../components/Shell'
import { Button, IconButton, cx, iconProps, useWide } from '../../components/ui'
import { moveMeal } from '../../lib/actions'
import { addDays, dayName, dayNumber, today, weekDays, weekLabel, weekStartOf } from '../../lib/dates'
import { live } from '../../lib/db'
import { buzz, softTick } from '../../lib/feedback'
import { navigate } from '../../lib/router'
import { capitalize } from '../../lib/text'
import { SLOTS, SLOT_LABEL, type Meal, type Recipe, type Slot } from '../../lib/types'
import { AddMealSheet } from './AddMealSheet'
import { MealSheet } from './MealSheet'
import { WeekShoppingSheet } from './WeekShoppingSheet'

type Target = { date: string | null; slot: Slot | null }

const zoneId = (t: Target) => `zone|${t.date ?? ''}|${t.slot ?? ''}`
function parseZone(id: string): Target {
  const [, date, slot] = id.split('|')
  return { date: date || null, slot: (slot || null) as Slot | null }
}

export function WeekScreen({ weekStart }: { weekStart?: string }) {
  const ws = weekStart && /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? weekStartOf(weekStart) : weekStartOf(today())
  const meals = useLiveQuery(() => live.meals(ws), [ws])
  const recipes = useLiveQuery(live.recipes, [], [])
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes])
  const [adding, setAdding] = useState<Target | null>(null)
  const [open, setOpen] = useState<Meal | null>(null)
  const [shopping, setShopping] = useState(false)
  const [dragging, setDragging] = useState<Meal | null>(null)
  const lastDrag = useRef(0)
  const wide = useWide()
  const now = today()
  const isThisWeek = ws === weekStartOf(now)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )

  const at = (t: Target) =>
    (meals ?? []).filter((m) => m.date === t.date && m.slot === t.slot).sort((a, b) => a.order - b.order)
  const unplaced = at({ date: null, slot: null })

  const onEnd = (e: DragEndEvent) => {
    setDragging(null)
    lastDrag.current = Date.now()
    const meal = (meals ?? []).find((m) => m.id === e.active.id)
    if (!meal || !e.over) return
    const t = parseZone(String(e.over.id))
    if (t.date === meal.date && t.slot === meal.slot) return
    void moveMeal(meal, ws, t.date, t.slot)
    softTick()
    buzz(10)
  }

  const openMeal = (m: Meal) => {
    if (Date.now() - lastDrag.current < 250) return
    setOpen(m)
  }

  const hasRecipes = (meals ?? []).some((m) => m.recipeId && byId.has(m.recipeId))

  return (
    <div>
      <Header
        title="Semaine"
        wide
        actions={
          hasRecipes ? (
            <IconButton label="Courses de la semaine" onClick={() => setShopping(true)}>
              <ShoppingBasket {...iconProps} />
            </IconButton>
          ) : undefined
        }
        below={
          <div className="mx-auto flex max-w-6xl items-center gap-1 px-2 pb-2 md:px-6">
            <IconButton label="Semaine précédente" onClick={() => navigate(`semaine/${addDays(ws, -7)}`, { replace: true })}>
              <ChevronLeft size={20} strokeWidth={1.75} />
            </IconButton>
            <div className="min-w-0 flex-1 text-center text-[15px] font-medium text-ink-2 md:flex-none md:px-2">
              {weekLabel(ws)}
            </div>
            <IconButton label="Semaine suivante" onClick={() => navigate(`semaine/${addDays(ws, 7)}`, { replace: true })}>
              <ChevronRight size={20} strokeWidth={1.75} />
            </IconButton>
            <div className="hidden flex-1 md:block" />
            {!isThisWeek && (
              <Button variant="ghost" className="h-9" onClick={() => navigate('semaine', { replace: true })}>
                Aujourd'hui
              </Button>
            )}
          </div>
        }
      />

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => {
          setDragging((meals ?? []).find((m) => m.id === e.active.id) ?? null)
          buzz(8)
        }}
        onDragEnd={onEnd}
        onDragCancel={() => setDragging(null)}
      >
        <main className="mx-auto max-w-6xl px-3 pb-[calc(var(--bottom)+40px)] md:px-6">
          <AnimatePresence initial={false}>
            {(unplaced.length > 0 || dragging) && (
              <motion.section
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <Zone target={{ date: null, slot: null }} className="mb-3 rounded-3xl bg-surface p-3">
                  <div className="mb-1 flex items-center justify-between pl-2">
                    <div className="text-[12px] font-medium tracking-[0.09em] text-ink-3 uppercase">À caser</div>
                    <IconButton label="Ajouter un repas à caser" className="size-8" onClick={() => setAdding({ date: null, slot: null })}>
                      <Plus size={17} strokeWidth={1.75} />
                    </IconButton>
                  </div>
                  <div className="flex min-h-11 flex-wrap gap-2">
                    <AnimatePresence initial={false}>
                      {unplaced.map((m) => (
                        <MealChip key={m.id} meal={m} recipe={m.recipeId ? byId.get(m.recipeId) : undefined} onOpen={() => openMeal(m)} />
                      ))}
                    </AnimatePresence>
                  </div>
                </Zone>
              </motion.section>
            )}
          </AnimatePresence>

          <div className={cx(wide ? 'grid grid-cols-7 gap-2' : 'flex flex-col gap-3')}>
            {weekDays(ws).map((d) => {
              const isToday = d === now
              return (
                <section key={d} className={cx('rounded-3xl', wide ? 'bg-surface/60 p-2' : 'bg-surface px-3 pt-3 pb-2')}>
                  <div className={cx('flex items-baseline gap-2 px-2 pb-1', wide && 'flex-col gap-0 pb-2')}>
                    <span className={cx('font-display text-[19px] font-medium tracking-tight', isToday && 'text-accent')}>
                      {capitalize(dayName(d))}
                    </span>
                    <span className="text-[14px] text-ink-3">{isToday ? "aujourd'hui" : dayNumber(d)}</span>
                  </div>
                  {SLOTS.map((s) => {
                    const t = { date: d, slot: s }
                    const list = at(t)
                    return (
                      <Zone key={s} target={t} className={cx('flex rounded-2xl', wide ? 'flex-col gap-1 p-1' : 'items-start gap-2 px-1 py-0.5')}>
                        <div
                          className={cx(
                            'shrink-0 text-[13px] text-ink-3',
                            wide ? 'flex items-center justify-between pl-1' : 'w-14 pt-[10px] pl-1',
                          )}
                        >
                          {SLOT_LABEL[s]}
                          {wide && (
                            <IconButton label={`Ajouter un repas ${SLOT_LABEL[s].toLowerCase()}`} className="size-7 text-ink-3" onClick={() => setAdding(t)}>
                              <Plus size={15} strokeWidth={1.75} />
                            </IconButton>
                          )}
                        </div>
                        <div className={cx('flex min-w-0 flex-1 flex-wrap gap-1.5', wide && 'flex-col empty:hidden')}>
                          <AnimatePresence initial={false}>
                            {list.map((m) => (
                              <MealChip key={m.id} meal={m} recipe={m.recipeId ? byId.get(m.recipeId) : undefined} onOpen={() => openMeal(m)} />
                            ))}
                          </AnimatePresence>
                          {!wide && (
                            <IconButton
                              label={`Ajouter un repas ${dayName(d)} ${SLOT_LABEL[s].toLowerCase()}`}
                              className="size-10 text-ink-3"
                              onClick={() => setAdding(t)}
                            >
                              <Plus size={17} strokeWidth={1.75} />
                            </IconButton>
                          )}
                        </div>
                      </Zone>
                    )
                  })}
                </section>
              )
            })}
          </div>
          <div className="flex justify-center pt-6">
            <Button variant="ghost" icon={<Plus size={17} strokeWidth={1.75} />} onClick={() => setAdding({ date: null, slot: null })}>
              Repas à caser plus tard
            </Button>
          </div>
        </main>

        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
          {dragging && (
            <div className="rounded-2xl bg-surface px-3.5 py-2.5 text-[15px] font-medium shadow-[0_12px_36px_rgba(40,28,20,0.2)]">
              {dragging.recipeId ? (byId.get(dragging.recipeId)?.title ?? dragging.title) : dragging.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <AddMealSheet target={adding} weekStart={ws} onClose={() => setAdding(null)} />
      <MealSheet meal={open} recipe={open?.recipeId ? byId.get(open.recipeId) : undefined} onClose={() => setOpen(null)} />
      <WeekShoppingSheet open={shopping} onClose={() => setShopping(false)} meals={meals ?? []} recipes={byId} />
    </div>
  )
}

function Zone({ target, className, children }: { target: Target; className?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: zoneId(target) })
  return (
    <div ref={setNodeRef} className={cx(className, 'transition-colors duration-150', isOver && 'bg-accent-soft')}>
      {children}
    </div>
  )
}

function MealChip({ meal, recipe, onOpen }: { meal: Meal; recipe?: Recipe; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: meal.id })
  return (
    <motion.button
      ref={setNodeRef}
      type="button"
      layout
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: isDragging ? 0.3 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={{ type: 'spring', stiffness: 500, damping: 34 }}
      whileTap={{ scale: 0.96 }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onContextMenu={(e) => e.preventDefault()}
      className={cx(
        'no-callout max-w-full touch-manipulation truncate rounded-2xl bg-sunken px-3.5 py-2.5 text-left text-[15px] leading-tight',
        recipe ? 'font-medium text-ink' : 'text-ink-2',
      )}
    >
      {recipe?.title ?? meal.title}
    </motion.button>
  )
}
