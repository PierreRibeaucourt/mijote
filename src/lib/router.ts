import { useSyncExternalStore } from 'react'

/** Navigation par l'ancre de l'URL (#/recettes/…) : rien à configurer côté GitHub Pages. */

export interface Route {
  path: string[]
  query: URLSearchParams
  key: string
}

function parse(): Route {
  const h = location.hash.replace(/^#\/?/, '')
  const [p, q = ''] = h.split('?')
  const path = p.split('/').filter(Boolean).map(decodeURIComponent)
  return { path, query: new URLSearchParams(q), key: path.join('/') }
}

let current = parse()
const listeners = new Set<() => void>()

/* Défilement : un nouvel écran s'ouvre en haut, un retour arrière retrouve sa position. */
history.scrollRestoration = 'manual'
const positions = new Map<string, number>()
let shownHash = location.hash
let fresh = false

const emit = () => {
  positions.set(shownHash, window.scrollY)
  shownHash = location.hash
  current = parse()
  listeners.forEach((l) => l())
}
window.addEventListener('hashchange', emit)

/** À appeler après le rendu d'un nouvel écran (useLayoutEffect sur la clé de la route). */
export function applyScroll() {
  const y = fresh ? 0 : (positions.get(location.hash) ?? 0)
  fresh = false
  window.scrollTo(0, y)
  if (y === 0) return
  // Le contenu arrive parfois juste après (base locale) : on réessaie tant que la page était trop courte.
  for (const ms of [40, 120, 300]) setTimeout(() => window.scrollY < y - 2 && window.scrollTo(0, y), ms)
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

/** Chaque entrée poussée par l'app retient d'où l'on venait : c'est ce qui rend « Retour » fiable. */
type NavState = { from?: string } | null
const cameFrom = () => (history.state as NavState)?.from
const pathOf = (hash: string) => hash.split('?')[0]

export function navigate(to: string, opts: { replace?: boolean; restore?: boolean } = {}) {
  const url = `#/${to.replace(/^[#/]+/, '')}`
  if (url === location.hash) return
  fresh = !opts.restore
  if (opts.replace) history.replaceState(history.state, '', url)
  else history.pushState({ from: location.hash || '#/' } satisfies NavState, '', url)
  emit()
}

/** Revenir à l'écran précédent de l'app, ou à une page de repli si on est arrivé directement. */
export function goBack(fallback: string) {
  if (cameFrom()) history.back()
  else navigate(fallback, { replace: true })
}

/**
 * Remonter d'un niveau (recette → recettes, liste → listes), quel que soit le chemin pris pour arriver là.
 * Si l'écran d'avant est justement le parent, on recule dans l'historique pour ne pas l'empiler.
 */
export function goUp(parent: string) {
  const target = `#/${parent.replace(/^[#/]+/, '')}`
  const from = cameFrom()
  // Arrivé depuis un carnet, on y retourne : c'est le vrai parent de la recette.
  const fromBook = parent === 'recettes' && from?.startsWith('#/recettes/carnet/')
  if (from && (pathOf(from) === pathOf(target) || fromBook)) history.back()
  else navigate(parent, { replace: true, restore: true })
}

export type Tab = 'liste' | 'recettes' | 'semaine'

export function tabOf(route: Route): Tab | null {
  const first = route.path[0] ?? 'liste'
  if (first === 'listes') return 'liste'
  return first === 'liste' || first === 'recettes' || first === 'semaine' ? first : null
}

/** Dernière page vue dans chaque onglet, pour y revenir en touchant l'onglet. */
const lastByTab: Record<Tab, string> = { liste: 'liste', recettes: 'recettes', semaine: 'semaine' }

listeners.add(() => {
  const tab = tabOf(current)
  if (tab && !current.path.includes('cuisiner')) lastByTab[tab] = location.hash.replace(/^#\/?/, '')
})

/** Racine de chaque onglet, où mène un second toucher sur l'onglet déjà ouvert. */
const ROOT: Record<Tab, string> = { liste: 'listes', recettes: 'recettes', semaine: 'semaine' }

export function openTab(tab: Tab, active: boolean) {
  navigate(active ? ROOT[tab] : lastByTab[tab])
}
