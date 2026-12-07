import { liveQuery, type Observable } from 'dexie'
import { useObservable } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import { db } from './db'

/**
 * Une fenêtre cachée ne touche plus à la base locale.
 *
 * Toutes les fenêtres de Mijote d'un même appareil partagent la base (l'app installée et
 * l'onglet du navigateur qui a servi à l'installer, par exemple). Android peut geler une
 * fenêtre en arrière-plan au milieu d'une lecture : la base reste alors verrouillée pour les
 * autres, et l'app semble vide ou figée. Quelques secondes après avoir été cachée, une
 * fenêtre cesse donc de lire et d'écrire ; elle reprend dès qu'on y revient.
 */

const GRACE = 3_000

let awake = document.visibilityState === 'visible'
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(value: boolean) {
  if (value === awake) return
  awake = value
  // Endormie, la fenêtre lâche aussi la base : rien ne la retient, pas même une mise à niveau
  // de la base par une version plus récente de l'app. La prochaine lecture la rouvre.
  if (!value) db.close({ disableAutoOpen: false })
  listeners.forEach((l) => l())
}

document.addEventListener('visibilitychange', () => {
  clearTimeout(timer)
  if (document.visibilityState === 'visible') set(true)
  else timer = setTimeout(() => set(false), GRACE)
})
// Le navigateur prévient parfois juste avant de geler la page.
document.addEventListener('freeze', () => set(false))
document.addEventListener('resume', () => set(document.visibilityState === 'visible'))

export const isAwake = () => awake

export function onAwakeChange(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Ne donne rien : une fenêtre endormie garde ce qu'elle affichait. */
const NOTHING = { subscribe: () => ({ unsubscribe() {}, closed: false }) } as unknown as Observable<never>

/**
 * À utiliser à la place de celui de dexie-react-hooks : même usage, mais la requête
 * se met en sommeil avec la fenêtre et se relance à son retour.
 */
export function useLiveQuery<T>(querier: () => Promise<T> | T, deps?: unknown[]): T | undefined
export function useLiveQuery<T, D>(querier: () => Promise<T> | T, deps: unknown[], defaultResult: D): T | D
export function useLiveQuery<T, D>(querier: () => Promise<T> | T, deps: unknown[] = [], defaultResult?: D): T | D | undefined {
  const on = useSyncExternalStore(onAwakeChange, isAwake)
  return useObservable<T, D | undefined>(() => (on ? liveQuery(querier) : NOTHING), [...deps, on], defaultResult)
}
