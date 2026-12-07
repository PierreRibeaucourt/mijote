import { ArrowRightLeft, BookOpen, FilePlus2, ShoppingBasket, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Sheet, SheetAction } from '../../components/Sheet'
import { toast } from '../../components/toast'
import { Input, Label, Stepper, iconProps } from '../../components/ui'
import { deleteMeal, moveMeal, restoreMeal, updateMeal } from '../../lib/actions'
import { dayName } from '../../lib/dates'
import { buzz, softTick } from '../../lib/feedback'
import { navigate } from '../../lib/router'
import { SLOT_LABEL, type Meal, type Recipe } from '../../lib/types'
import { WeekPicker } from './WeekPicker'

export function MealSheet({ meal, recipe, onClose }: { meal: Meal | null; recipe?: Recipe; onClose: () => void }) {
  const [moving, setMoving] = useState(false)
  const [title, setTitle] = useState('')
  useEffect(() => {
    if (meal) {
      setMoving(false)
      setTitle(meal.title)
    }
  }, [meal])

  if (!meal) return <Sheet open={false} onClose={onClose}>{null}</Sheet>

  const servings = meal.servings ?? recipe?.servings ?? 4
  const where = meal.date ? `${dayName(meal.date)} ${SLOT_LABEL[meal.slot!].toLowerCase()}` : 'À caser'

  const close = () => {
    if (!recipe && title.trim() && title.trim() !== meal.title) void updateMeal(meal, { title: title.trim() })
    onClose()
  }

  return (
    <Sheet open={!!meal} onClose={close} title={recipe?.title ?? meal.title}>
      <div className="-mt-1 mb-3 text-[15px] text-ink-3 first-letter:uppercase">{where}</div>
      {moving ? (
        <WeekPicker
          initialWeek={meal.weekStart}
          onPick={(ws, date, slot) => {
            void moveMeal(meal, ws, date, slot)
            softTick()
            buzz(10)
            onClose()
          }}
        />
      ) : (
        <>
          {!recipe && (
            <div className="mb-3">
              <Label>Repas</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && close()} />
            </div>
          )}
          {recipe && (
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-[15px] text-ink-2">Convives</span>
              <Stepper value={servings} onChange={(v) => void updateMeal(meal, { servings: v })} />
            </div>
          )}
          {recipe ? (
            <SheetAction icon={<BookOpen {...iconProps} />} onClick={() => navigate(`recettes/${recipe.id}?p=${servings}`)}>
              Ouvrir la recette
            </SheetAction>
          ) : (
            <SheetAction
              icon={<FilePlus2 {...iconProps} />}
              onClick={() => navigate(`recettes/nouvelle?titre=${encodeURIComponent(title.trim() || meal.title)}&repas=${meal.id}`)}
            >
              Créer la recette
            </SheetAction>
          )}
          {recipe && (
            <SheetAction
              icon={<ShoppingBasket {...iconProps} />}
              onClick={() => navigate(`recettes/${recipe.id}?courses=1&p=${servings}`)}
            >
              Ajouter les ingrédients aux courses
            </SheetAction>
          )}
          <SheetAction icon={<ArrowRightLeft {...iconProps} />} onClick={() => setMoving(true)}>
            Déplacer
          </SheetAction>
          <SheetAction
            icon={<Trash2 {...iconProps} />}
            tone="danger"
            onClick={() => {
              void deleteMeal(meal)
              onClose()
              toast(`${recipe?.title ?? meal.title} retiré`, { label: 'Annuler', run: () => void restoreMeal(meal) })
            }}
          >
            Retirer de la semaine
          </SheetAction>
        </>
      )}
    </Sheet>
  )
}
