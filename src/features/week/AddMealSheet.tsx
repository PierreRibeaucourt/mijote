import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, FilePlus2, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Sheet, SheetAction } from '../../components/Sheet'
import { Input, iconProps } from '../../components/ui'
import { addMeal } from '../../lib/actions'
import { dayName } from '../../lib/dates'
import { live } from '../../lib/db'
import { buzz, softTick } from '../../lib/feedback'
import { navigate } from '../../lib/router'
import { formatMinutes, stripAccents } from '../../lib/text'
import { SLOT_LABEL, type Slot } from '../../lib/types'
import { totalMinutes } from '../recipes/parts'

const norm = (s: string) => stripAccents(s.toLowerCase())

export function AddMealSheet({
  target,
  weekStart,
  onClose,
}: {
  target: { date: string | null; slot: Slot | null } | null
  weekStart: string
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const recipes = useLiveQuery(live.recipes, [], [])
  useEffect(() => {
    if (target) setQ('')
  }, [target])

  const matches = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    const list = [...recipes].sort((a, b) => b.updatedAt - a.updatedAt)
    return (words.length ? list.filter((r) => words.every((w) => norm(r.title).includes(w))) : list).slice(0, 6)
  }, [recipes, q])

  const where = target?.date ? `${dayName(target.date)} ${SLOT_LABEL[target.slot!].toLowerCase()}` : 'À caser'

  const add = async (fields: { title: string; recipeId?: string; servings?: number }) => {
    if (!target) return null
    const m = await addMeal({ weekStart, date: target.date, slot: target.slot, ...fields })
    softTick()
    buzz(10)
    onClose()
    return m
  }

  const title = q.trim()

  return (
    <Sheet open={!!target} onClose={onClose} title={<span className="capitalize">{where}</span>}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (title) void add({ title })
        }}
        className="pt-1 pb-2"
      >
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qu'est-ce qu'on mange ?" enterKeyHint="done" />
      </form>
      {title && (
        <>
          <SheetAction icon={<Plus {...iconProps} />} onClick={() => void add({ title })}>
            Ajouter « {title} »
          </SheetAction>
          <SheetAction
            icon={<FilePlus2 {...iconProps} />}
            onClick={async () => {
              const m = await add({ title })
              if (m) navigate(`recettes/nouvelle?titre=${encodeURIComponent(title)}&repas=${m.id}`)
            }}
          >
            Créer la recette « {title} »
          </SheetAction>
        </>
      )}
      {matches.length > 0 && (
        <>
          <div className="px-1 pt-4 pb-1 text-[12px] font-medium tracking-[0.09em] text-ink-3 uppercase">
            {title ? 'Recettes' : 'Recettes récentes'}
          </div>
          {matches.map((r) => {
            const t = totalMinutes(r)
            return (
              <SheetAction
                key={r.id}
                icon={<BookOpen {...iconProps} />}
                detail={t ? formatMinutes(t) : undefined}
                onClick={() => void add({ title: r.title, recipeId: r.id, servings: r.servings })}
              >
                {r.title}
              </SheetAction>
            )
          })}
        </>
      )}
    </Sheet>
  )
}
