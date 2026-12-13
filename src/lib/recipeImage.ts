import { ApiError, api, apiAvailable, storedSession } from './api'
import type { Recipe } from './types'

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
  if (!apiAvailable || !storedSession()) throw new ImageError(MESSAGES.local)
  if (!navigator.onLine) throw new ImageError(MESSAGES.offline)
  const ingredients = r.ingredientGroups.flatMap((g) => g.items.map((i) => i.raw.trim()).filter(Boolean))
  if (!r.title.trim() && !ingredients.length) throw new ImageError("Donne d'abord un nom à la recette.")
  try {
    return await api<Blob>('image', {
      method: 'POST',
      json: {
        title: r.title.trim(),
        ingredients,
        steps: r.steps.map((s) => [s.title, s.text].filter(Boolean).join(' : ')).filter(Boolean),
      },
      timeout: 90_000,
      as: 'blob',
    })
  } catch (e) {
    const code = e instanceof ApiError ? (e.status === 404 ? 'config' : e.code) : 'image'
    throw new ImageError(MESSAGES[code] ?? "L'image n'a pas pu être créée. Réessaie dans un instant.")
  }
}
