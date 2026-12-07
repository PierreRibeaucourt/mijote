import { useSyncExternalStore } from 'react'

/** Réglages propres à cet appareil (pas synchronisés). */
export interface Prefs {
  sound: boolean
  vibration: boolean
  hideChecked: boolean
  lastStoreId?: string
  installDismissedAt?: number
}

const KEY = 'mijote:prefs'
const DEFAULTS: Prefs = { sound: true, vibration: true, hideChecked: false }

let prefs: Prefs = (() => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
})()

const listeners = new Set<() => void>()

export function getPrefs(): Prefs {
  return prefs
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs = { ...prefs, [key]: value }
  localStorage.setItem(KEY, JSON.stringify(prefs))
  listeners.forEach((l) => l())
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => prefs,
  )
}
