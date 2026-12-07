import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface State {
  /** Chrome a proposé l'installation : on peut l'afficher avec notre propre bouton. */
  canPrompt: boolean
  /** L'app est déjà installée sur ce téléphone (on est dans le navigateur). */
  installedElsewhere: boolean
}

let deferred: BeforeInstallPromptEvent | null = null
let state: State = { canPrompt: false, installedElsewhere: false }
const listeners = new Set<() => void>()
const set = (s: Partial<State>) => {
  state = { ...state, ...s }
  listeners.forEach((l) => l())
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as BeforeInstallPromptEvent
  set({ canPrompt: true })
})
window.addEventListener('appinstalled', () => {
  deferred = null
  set({ canPrompt: false, installedElsewhere: true })
})

export const isStandalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const isMobile = (): boolean => /Android|iPhone|iPad/i.test(navigator.userAgent)
export const isAndroid = (): boolean => /Android/i.test(navigator.userAgent)

async function detectInstalled() {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }
  if (isStandalone() || !nav.getInstalledRelatedApps) return
  try {
    const apps = await nav.getInstalledRelatedApps()
    if (apps.length) set({ installedElsewhere: true })
  } catch {
    // API absente ou refusée : on ne sait pas, on ne montre rien.
  }
}
void detectInstalled()

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  set({ canPrompt: false })
  return outcome === 'accepted'
}

export function useInstall(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** Lien Android qui demande à ouvrir l'adresse dans l'app installée plutôt que dans Chrome. */
export function openInAppHref(): string {
  return `intent://${location.host}${location.pathname}#Intent;scheme=https;action=android.intent.action.VIEW;end`
}
