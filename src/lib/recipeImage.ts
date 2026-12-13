import { ApiError, api, apiAvailable, storedSession } from './api'
import { storePhoto } from './actions'
import { put } from './data'
import { db } from './db'
import type { Book, Recipe } from './types'

const MESSAGES: Record<string, string> = {
  offline: 'Il faut du réseau pour créer une image.',
  local: 'Connecte-toi à ton compte pour créer une image.',
  config: "La création d'images n'est pas encore activée.",
  quota: 'La limite gratuite du jour est atteinte. Réessaie demain.',
  auth: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
}

export class ImageError extends Error {}

/** Fait dessiner le plat : Gemini le décrit d'après la recette, Workers AI (FLUX) le dessine. */
export async function createRecipeImage(r: Recipe): Promise<Blob> {
  const ingredients = r.ingredientGroups.flatMap((g) => g.items.map((i) => i.raw.trim()).filter(Boolean))
  if (!r.title.trim() && !ingredients.length) throw new ImageError("Donne d'abord un nom à la recette.")
  return draw({
    title: r.title.trim(),
    ingredients,
    steps: r.steps.map((s) => [s.title, s.text].filter(Boolean).join(' : ')).filter(Boolean),
  })
}

/** Couverture d'un carnet : quelques-uns de ses plats ensemble, d'après son nom et ses recettes. */
export function createBookCover(book: Book, recipes: Recipe[]): Promise<Blob> {
  return draw({ kind: 'carnet', title: book.name, recipes: recipes.slice(0, 12).map((r) => r.title.trim()).filter(Boolean) })
}

/**
 * Crée l'image de chaque recette qui n'en a pas, une à la fois.
 * La recette est relue juste avant : une photo ajoutée entre-temps n'est jamais remplacée.
 */
export async function fillMissingImages(recipes: Recipe[], onStep: (done: number) => void): Promise<number> {
  let done = 0
  for (const r of recipes) {
    const pid = await storePhoto(await createRecipeImage(r))
    const fresh = await db.recipes.get(r.id)
    if (fresh && !fresh.deleted && !fresh.photoId) await put('recipes', { ...fresh, photoId: pid })
    onStep(++done)
  }
  return done
}

async function draw(json: object): Promise<Blob> {
  if (!apiAvailable || !storedSession()) throw new ImageError(MESSAGES.local)
  if (!navigator.onLine) throw new ImageError(MESSAGES.offline)
  try {
    return await api<Blob>('image', { method: 'POST', json, timeout: 90_000, as: 'blob' })
  } catch (e) {
    const code = e instanceof ApiError ? (e.status === 404 ? 'config' : e.code) : 'image'
    throw new ImageError(MESSAGES[code] ?? "L'image n'a pas pu être créée. Réessaie dans un instant.")
  }
}
