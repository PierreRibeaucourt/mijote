import { describe, expect, it } from 'vitest'
import { formatWeight, isStale, nutritionBasis, toNutrition, totals } from './calories'
import { parseIngredient } from './ingredient'
import type { Recipe } from './types'

const recipe = (lines: string[], servings = 4): Recipe => ({
  id: 'r',
  title: 'Gâteau',
  servings,
  ingredientGroups: [{ id: 'g', items: lines.map((raw, i) => ({ id: String(i), ...parseIngredient(raw) })) }],
  steps: [],
  createdAt: 0,
  updatedAt: 0,
})

describe('calories', () => {
  it("fait les additions lui-même et ramène le poids cuit à une valeur plausible", () => {
    const n = toNutrition(
      {
        items: [
          { name: 'farine', grams: 200, kcal100: 364 },
          { name: 'beurre', grams: 100, kcal100: 745 },
          { name: 'eau', grams: -5, kcal100: 0 },
          { name: 'huile', grams: 10, kcal100: 5000 },
        ],
        cookedGrams: 50,
      },
      'b',
    )
    expect(n.items.map((i) => i.kcal)).toEqual([728, 745, 0, 90])
    expect(n.items[2].grams).toBe(0)
    // 310 g crus : jamais moins d'un tiers une fois cuit.
    expect(n.cookedGrams).toBe(103)
    const t = totals(n, 4)
    expect(t.kcal).toBe(1563)
    expect(Math.round(t.perServing)).toBe(391)
    expect(Math.round(t.per100g)).toBe(1517)
  })

  it('le calcul se périme seulement quand les ingrédients changent', () => {
    const r = recipe(['200 g de farine', '3 œufs'])
    const withN = { ...r, nutrition: { items: [], cookedGrams: 1, basis: nutritionBasis(r), at: 0 } }
    expect(isStale(withN)).toBe(false)
    expect(isStale({ ...withN, title: 'Autre', steps: [{ id: 's', text: 'Cuire' }] })).toBe(false)
    expect(isStale({ ...withN, ingredientGroups: recipe(['250 g de farine', '3 œufs']).ingredientGroups })).toBe(true)
    // Relu depuis un texte écrit autrement, le même ingrédient ne compte pas comme un changement.
    expect(nutritionBasis(recipe(['200 g  de farine', '3 œufs']))).toBe(nutritionBasis(r))
  })

  it('écrit les poids simplement', () => {
    expect(formatWeight(1234)).toBe('1,2 kg')
    expect(formatWeight(854)).toBe('850 g')
    expect(formatWeight(12.4)).toBe('12 g')
  })
})
