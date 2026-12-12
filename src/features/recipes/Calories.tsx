import { Flame, LoaderCircle, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { toast } from '../../components/toast'
import { Button } from '../../components/ui'
import { setNutrition } from '../../lib/actions'
import { CaloriesError, estimateCalories, formatWeight, isStale, totals } from '../../lib/calories'
import { softTick } from '../../lib/feedback'
import type { Recipe } from '../../lib/types'

const kcal = (v: number) => Math.round(v).toLocaleString('fr-FR')

/** Lance l'estimation et l'enregistre avec la recette. */
function useEstimate(recipe: Recipe) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (busy) return
    setBusy(true)
    try {
      await setNutrition(recipe.id, await estimateCalories(recipe))
      softTick()
    } catch (e) {
      toast(e instanceof CaloriesError ? e.message : "Le calcul n'a pas abouti. Réessaie dans un instant.")
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

/** La ligne de la fiche : un bouton tant que rien n'est calculé, le résultat ensuite. */
export function CaloriesLine({ recipe }: { recipe: Recipe }) {
  const { busy, run } = useEstimate(recipe)
  const [open, setOpen] = useState(false)
  const n = recipe.nutrition
  const t = n && totals(n, recipe.servings)

  let label: string
  if (busy) label = 'Calcul des calories…'
  else if (t) label = `${kcal(t.per100g)} kcal / 100 g · ${kcal(t.perServing)} kcal par part${isStale(recipe) ? ' · à recalculer' : ''}`
  else label = 'Calculer les calories'

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => (n ? setOpen(true) : run())}
        className="-ml-0.5 flex items-center gap-2 py-1 text-left text-[15px] text-ink-2 transition-colors hover:text-ink disabled:hover:text-ink-2"
      >
        {busy ? (
          <LoaderCircle size={17} strokeWidth={1.75} className="shrink-0 animate-spin" />
        ) : (
          <Flame size={17} strokeWidth={1.75} className="shrink-0" />
        )}
        {label}
      </button>
      {n && <CaloriesSheet recipe={recipe} open={open} onClose={() => setOpen(false)} busy={busy} onRecalc={run} />}
    </>
  )
}

function CaloriesSheet({
  recipe,
  open,
  onClose,
  busy,
  onRecalc,
}: {
  recipe: Recipe
  open: boolean
  onClose: () => void
  busy: boolean
  onRecalc: () => void
}) {
  const n = recipe.nutrition!
  const t = totals(n, recipe.servings)
  const stale = isStale(recipe)
  const parts = recipe.servings > 1 ? `${recipe.servings} parts` : '1 part'

  return (
    <Sheet open={open} onClose={onClose} title="Calories">
      <div className="grid grid-cols-3 gap-3 pt-1 pb-4">
        <Figure value={kcal(t.per100g)} label="kcal pour 100 g" />
        <Figure value={kcal(t.perServing)} label="kcal par part" />
        <Figure value={kcal(t.kcal)} label="kcal en tout" />
      </div>
      <p className="text-[15px] text-ink-2">
        Pour {parts}, environ {formatWeight(n.cookedGrams)} une fois prêt.
      </p>
      {stale && <p className="mt-2 text-[15px] text-ink">Les ingrédients ont changé depuis ce calcul.</p>}

      <ul className="mt-4 border-t border-line/70">
        {n.items.map((i, k) => (
          <li key={k} className="flex items-baseline gap-3 border-b border-line/70 py-2.5 text-[15px]">
            <span className="min-w-0 flex-1 truncate">{i.name}</span>
            <span className="shrink-0 text-ink-3 tabular-nums">{formatWeight(i.grams)}</span>
            <span className="w-[72px] shrink-0 text-right text-ink-2 tabular-nums">{kcal(i.kcal)} kcal</span>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[13px] leading-relaxed text-ink-3">
        Estimation de Gemini d'après les tables nutritionnelles, à 10 ou 20 % près. Le poids une fois prêt tient compte de
        l'eau qui s'évapore ou qui est absorbée à la cuisson.
      </p>
      <div className="mt-4 flex justify-end">
        <Button
          variant={stale ? 'primary' : 'secondary'}
          disabled={busy}
          icon={busy ? <LoaderCircle size={17} strokeWidth={2} className="animate-spin" /> : <RotateCw size={17} strokeWidth={1.75} />}
          onClick={onRecalc}
        >
          {busy ? 'Calcul en cours' : 'Recalculer'}
        </Button>
      </div>
    </Sheet>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="font-display text-[28px] leading-none tabular-nums">{value}</div>
      <div className="mt-1.5 text-[13px] leading-tight text-ink-2">{label}</div>
    </div>
  )
}
