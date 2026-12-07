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

let depth = 0

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const url = `#/${to.replace(/^[#/]+/, '')}`
  if (url === location.hash) return
  fresh = true
  if (opts.replace) {
    history.replaceState(history.state, '', url)
    emit()
  } else {
    depth++
    location.hash = url
  }
}

/** Retour arrière dans l'app, ou vers une page de repli si on est arrivé directement. */
export function goBack(fallback: string) {
  if (depth > 0) {
    depth--
    history.back()
  } else navigate(fallback, { replace: true })
}

export type Tab = 'liste' | 'recettes' | 'semaine'

export function tabOf(route: Route): Tab | null {
  const first = route.path[0] ?? 'liste'
  return first === 'liste' || first === 'recettes' || first === 'semaine' ? first : null
}

/** Dernière page vue dans chaque onglet, pour y revenir en touchant l'onglet. */
const lastByTab: Record<Tab, string> = { liste: 'liste', recettes: 'recettes', semaine: 'semaine' }

listeners.add(() => {
  const tab = tabOf(current)
  if (tab && !current.path.includes('cuisiner')) lastByTab[tab] = location.hash.replace(/^#\/?/, '')
})

export function openTab(tab: Tab, active: boolean) {
  navigate(active ? tab : lastByTab[tab])
}
