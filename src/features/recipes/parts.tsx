import { Fragment, type ReactNode } from 'react'
import { toast } from '../../components/toast'
import { cx } from '../../components/ui'
import { formatIngredientParts } from '../../lib/quantity'
import { capitalize, findDurations, formatMinutes } from '../../lib/text'
import { startTimer } from '../../lib/timers'
import type { Ingredient, Recipe } from '../../lib/types'

export function recipeMeta(r: Pick<Recipe, 'prepMinutes' | 'cookMinutes' | 'restMinutes'>): string[] {
  const out: string[] = []
  if (r.prepMinutes) out.push(`Préparation ${formatMinutes(r.prepMinutes)}`)
  if (r.cookMinutes) out.push(`Cuisson ${formatMinutes(r.cookMinutes)}`)
  if (r.restMinutes) out.push(`Repos ${formatMinutes(r.restMinutes)}`)
  return out
}

export function totalMinutes(r: Pick<Recipe, 'prepMinutes' | 'cookMinutes' | 'restMinutes'>): number {
  return (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) + (r.restMinutes ?? 0)
}

export function IngredientText({ ing, factor, className }: { ing: Ingredient; factor: number; className?: string }) {
  const { amount, rest } = formatIngredientParts(ing, factor)
  return (
    <span className={className}>
      {amount && <span className="font-semibold">{amount} </span>}
      {rest}
      {ing.note && <span className="text-ink-3">, {ing.note}</span>}
    </span>
  )
}

/** Texte d'étape où chaque durée se touche pour lancer un minuteur. */
export function StepText({ text: raw, label, className }: { text: string; label: string; className?: string }) {
  // Majuscule initiale : « Préparer » puis « émincer… » venait d'un titre détaché du texte.
  const text = capitalize(raw)
  const parts: ReactNode[] = []
  let at = 0
  for (const d of findDurations(text)) {
    parts.push(text.slice(at, d.start))
    parts.push(
      <button
        key={d.start}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          startTimer(label, d.minutes)
          toast(`Minuteur lancé : ${formatMinutes(d.minutes)}`)
        }}
        className="rounded-sm text-inherit underline decoration-ink-3 decoration-dotted decoration-[1.5px] underline-offset-[5px] transition-colors hover:text-accent hover:decoration-accent"
      >
        {text.slice(d.start, d.end)}
      </button>,
    )
    at = d.end
  }
  parts.push(text.slice(at))
  return (
    <span className={cx(className)}>
      {parts.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </span>
  )
}
