import { useLiveQuery } from 'dexie-react-hooks'
import { motion } from 'motion/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Button, IconButton, cx } from '../../components/ui'
import { addDays, dayShort, dayNumber, today, weekDays, weekLabel, weekStartOf } from '../../lib/dates'
import { live } from '../../lib/db'
import { SLOTS, SLOT_LABEL, type Slot } from '../../lib/types'

/** Grille jours × créneaux pour placer un repas, avec la semaine réglable. */
export function WeekPicker({
  initialWeek,
  onPick,
}: {
  initialWeek?: string
  onPick: (weekStart: string, date: string | null, slot: Slot | null) => void
}) {
  const [ws, setWs] = useState(initialWeek ?? weekStartOf(today()))
  const meals = useLiveQuery(() => live.meals(ws), [ws], [])
  const [picked, setPicked] = useState<string | null>(null)
  const now = today()

  const pick = (date: string | null, slot: Slot | null) => {
    setPicked(`${date}|${slot}`)
    setTimeout(() => onPick(ws, date, slot), 160)
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <IconButton label="Semaine précédente" onClick={() => setWs(addDays(ws, -7))}>
          <ChevronLeft size={20} strokeWidth={1.75} />
        </IconButton>
        <div className="text-[15px] font-medium">Semaine du {weekLabel(ws)}</div>
        <IconButton label="Semaine suivante" onClick={() => setWs(addDays(ws, 7))}>
          <ChevronRight size={20} strokeWidth={1.75} />
        </IconButton>
      </div>
      <div className="grid grid-cols-[3.75rem_repeat(3,minmax(0,1fr))] gap-1.5">
        <div />
        {SLOTS.map((s) => (
          <div key={s} className="pb-1 text-center text-[12px] font-medium text-ink-3">
            {SLOT_LABEL[s]}
          </div>
        ))}
        {weekDays(ws).map((d) => (
          <Fragment key={d}>
            <div className={cx('self-center text-[14px] capitalize', d === now ? 'font-semibold text-accent' : 'text-ink-2')}>
              {dayShort(d)} {dayNumber(d)}
            </div>
            {SLOTS.map((s) => {
              const here = meals.filter((m) => m.date === d && m.slot === s)
              const on = picked === `${d}|${s}`
              return (
                <motion.button
                  key={s}
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  animate={on ? { scale: [1, 1.08, 1] } : {}}
                  onClick={() => pick(d, s)}
                  className={cx(
                    'h-11 truncate rounded-xl px-2 text-[12px] transition-colors',
                    on ? 'bg-accent text-accent-ink' : 'bg-sunken text-ink-3 hover:bg-accent-soft',
                  )}
                >
                  {here.map((m) => m.title).join(', ')}
                </motion.button>
              )
            })}
          </Fragment>
        ))}
      </div>
      <Button className="mt-3 w-full" onClick={() => pick(null, null)}>
        À caser cette semaine
      </Button>
    </div>
  )
}
