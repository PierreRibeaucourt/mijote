import { put, remove } from './data'
import { db } from './db'
import { capitalize, productKey, productMatcher } from './text'
import type { PantryItem } from './types'

/**
 * Produits qu'on a presque toujours chez soi. Quand on ajoute une recette aux courses,
 * ils ne sont pas cochés d'office ; on les coche soi-même si on en manque.
 */
export const DEFAULT_PANTRY = [
  'Sel',
  'Poivre',
  "Huile d'olive",
  'Huile',
  'Vinaigre',
  'Farine',
  'Sucre',
  'Épices',
  'Paprika',
  'Cumin',
  'Curry',
  'Curcuma',
  'Cannelle',
  'Muscade',
  "Piment d'Espelette",
  'Herbes de Provence',
  'Origan',
]

/** Repère « liste de départ déjà posée » : il voyage avec le compte, la liste n'est donc posée qu'une fois. */
const SEEDED = 'placard:'
const pantryId = (name: string) => `placard:${productKey(name)}`
const entry = (name: string): PantryItem => ({ id: pantryId(name), name: capitalize(name.trim()), updatedAt: 0 })

export async function addToPantry(name: string) {
  if (!productKey(name)) return
  await put('pantry', entry(name))
}

export async function removeFromPantry(item: PantryItem) {
  await remove('pantry', item.id)
}

export async function ensurePantry() {
  if (await db.pantry.get(SEEDED)) return
  await put('pantry', { id: SEEDED, name: '', updatedAt: 0 }, ...DEFAULT_PANTRY.map(entry))
}

/**
 * Avant de rejoindre un compte depuis un usage sans compte : la liste de départ, jamais
 * retouchée, ne part pas. Le compte a peut-être déjà la sienne, qu'elle écraserait.
 */
export async function dropDefaultPantry() {
  const all = await db.pantry.toArray()
  const defaults = new Set([SEEDED, ...DEFAULT_PANTRY.map(pantryId)])
  if (all.length === defaults.size && all.every((p) => defaults.has(p.id) && !p.deleted)) await db.pantry.clear()
}

/** Ce produit fait-il partie de ceux qu'on a toujours ? */
export const pantryMatcher = (items: PantryItem[]) => productMatcher(items.map((p) => p.name))
