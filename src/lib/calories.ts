import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Nutrition, Recipe } from './types'

/**
 * Les ingrédients tels qu'ils comptent pour les calories. Lus champ par champ, et non dans leur
 * texte d'origine : réécrire une étape ou passer par l'éditeur texte ne rend pas le calcul périmé.
 */
export function nutritionBasis(r: Recipe): string {
  return r.ingredientGroups
    .flatMap((g) => g.items)
    .map((i) => [i.qty, i.qtyMax, i.qtyText, i.unit, i.name, i.note].map((v) => String(v ?? '').trim().toLowerCase()).join('|'))
    .join('\n')
}

export const isStale = (r: Recipe) => !!r.nutrition && r.nutrition.basis !== nutritionBasis(r)

export interface Totals {
  kcal: number
  per100g: number
  perServing: number
}

export function totals(n: Nutrition, servings: number): Totals {
  const kcal = n.items.reduce((s, i) => s + i.kcal, 0)
  return {
    kcal,
    per100g: n.cookedGrams > 0 ? (kcal / n.cookedGrams) * 100 : 0,
    perServing: kcal / Math.max(1, servings),
  }
}

/** « 1,2 kg », « 850 g ». */
export function formatWeight(g: number): string {
  if (g >= 1000) return `${(Math.round(g / 100) / 10).toLocaleString('fr-FR')} kg`
  return `${g >= 100 ? Math.round(g / 10) * 10 : Math.round(g)} g`
}

const MESSAGES: Record<string, string> = {
  offline: 'Il faut du réseau pour calculer les calories.',
  local: 'Connecte-toi à ton compte pour calculer les calories.',
  // Une fonction pas encore mise à jour ne connaît que les photos et refuse la demande.
  config: "Le calcul des calories n'est pas encore activé.",
  input: "Le calcul des calories n'est pas encore activé.",
  quota: 'La limite gratuite du jour est atteinte. Réessaie demain.',
  auth: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
}

export class CaloriesError extends Error {}

interface Answer {
  items: { name: string; grams: number; kcal100: number }[]
  cookedGrams: number
}

/** Demande l'estimation à Gemini, et la met au propre : c'est l'app qui fait les additions. */
export async function estimateCalories(r: Recipe): Promise<Nutrition> {
  if (!supabase) throw new CaloriesError(MESSAGES.local)
  if (!navigator.onLine) throw new CaloriesError(MESSAGES.offline)
  if (!(await supabase.auth.getSession()).data.session) throw new CaloriesError(MESSAGES.local)
  const ingredients = r.ingredientGroups.flatMap((g) =>
    g.items.map((i) => (g.name ? `${i.raw.trim()} (${g.name})` : i.raw.trim())).filter(Boolean),
  )
  if (!ingredients.length) throw new CaloriesError("Ajoute d'abord les ingrédients de la recette.")

  const { data, error } = await supabase.functions.invoke<{ calories: Answer }>('lire-recette', {
    body: {
      calories: {
        title: r.title,
        servings: r.servings,
        ingredients,
        steps: r.steps.map((s) => [s.title, s.text].filter(Boolean).join(' : ')),
      },
    },
  })
  if (error || !data?.calories) {
    let code = 'gemini'
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response
      code = res.status === 404 ? 'config' : ((await res.json().catch(() => null))?.error ?? code)
    } else if (!navigator.onLine) code = 'offline'
    throw new CaloriesError(MESSAGES[code] ?? "Le calcul n'a pas abouti. Réessaie dans un instant.")
  }
  return toNutrition(data.calories, nutritionBasis(r))
}

/** Écarte les valeurs absurdes : pas de poids négatif, rien au-dessus de l'huile (900 kcal pour 100 g). */
export function toNutrition(a: Answer, basis: string): Nutrition {
  const items = a.items
    .filter((i) => i && typeof i.name === 'string')
    .map((i) => {
      const grams = Math.max(0, Number(i.grams) || 0)
      const k = Math.min(900, Math.max(0, Number(i.kcal100) || 0))
      return { name: i.name.trim(), grams: Math.round(grams), kcal: Math.round((grams * k) / 100) }
    })
  const raw = items.reduce((s, i) => s + i.grams, 0)
  // Le plat cuit pèse entre un tiers et quatre fois ses ingrédients crus (le riz triple, une sauce réduit).
  const cooked = Number(a.cookedGrams) || raw
  const cookedGrams = Math.round(raw ? Math.min(raw * 4, Math.max(raw / 3, cooked)) : cooked)
  return { items, cookedGrams, basis, at: Date.now() }
}
