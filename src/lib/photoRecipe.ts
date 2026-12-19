import { parseIngredient } from './ingredient'
import { recipeToText } from './recipeText'
import { ApiError, api, apiAvailable, storedSession } from './api'

/** Pages prises depuis la liste des recettes, en attendant l'écran « Recette en photo ». */
export const pendingPhotos: File[] = []

export const MAX_PAGES = 8

interface ReadRecipe {
  title: string
  servings?: number | null
  prepMinutes?: number | null
  cookMinutes?: number | null
  restMinutes?: number | null
  ingredientGroups: { name?: string | null; items: string[] }[]
  steps: string[]
  tips: string[]
}

/**
 * Réduit une photo pour l'envoi : 2 048 px suffisent pour lire une écriture serrée,
 * et la page pèse alors quelques centaines de Ko.
 */
async function prepare(file: Blob): Promise<{ mimeType: string; data: string }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const url = canvas.toDataURL('image/jpeg', 0.82)
  return { mimeType: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }
}

const MESSAGES: Record<string, string> = {
  offline: 'Il faut du réseau pour lire les photos.',
  local: 'Connecte-toi à ton compte pour lire une recette en photo.',
  config: "La lecture des photos n'est pas encore activée.",
  quota: 'La limite gratuite du jour est atteinte. Réessaie demain.',
  busy: 'Gemini est débordé en ce moment. Réessaie dans quelques minutes.',
  empty: "Je ne trouve pas de recette sur ces photos. Essaie avec plus de lumière, la page bien à plat.",
  input: 'Ces photos sont trop lourdes. Essaie avec moins de pages.',
  auth: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
}

export class PhotoReadError extends Error {}

/** Envoie les pages à lire, et renvoie la recette au format texte de l'import. */
export async function readRecipePhotos(files: Blob[]): Promise<string> {
  if (!apiAvailable || !storedSession()) throw new PhotoReadError(MESSAGES.local)
  if (!navigator.onLine) throw new PhotoReadError(MESSAGES.offline)
  const pages = await Promise.all(files.map(prepare))
  let r: ReadRecipe
  try {
    r = (await api<{ recipe: ReadRecipe }>('gemini', { method: 'POST', json: { pages }, timeout: 120_000 })).recipe
  } catch (e) {
    const code = e instanceof ApiError ? (e.status === 404 ? 'config' : e.code) : 'gemini'
    throw new PhotoReadError(MESSAGES[code] ?? "La lecture n'a pas abouti. Réessaie dans un instant.")
  }
  const groups = r.ingredientGroups
    .map((g, i) => ({
      id: String(i),
      name: g.name?.trim() || undefined,
      items: g.items.filter((s) => s.trim()).map((raw, j) => ({ id: `${i}-${j}`, ...parseIngredient(raw) })),
    }))
    .filter((g) => g.items.length)
  return recipeToText({
    title: r.title.trim() || 'Recette',
    servings: r.servings && r.servings > 0 ? r.servings : 4,
    prepMinutes: r.prepMinutes ?? undefined,
    cookMinutes: r.cookMinutes ?? undefined,
    restMinutes: r.restMinutes ?? undefined,
    ingredientGroups: groups,
    steps: r.steps.filter((s) => s.trim()).map((text, i) => ({ id: String(i), text: text.trim() })),
    tips: r.tips.filter((t) => t.trim()),
  })
}
