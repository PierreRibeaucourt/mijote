import { useSyncExternalStore } from 'react'
import { dropEmptyDefaultStore } from './actions'
import { ApiError, api, apiAvailable, saveSession, setUnauthorizedHandler, storedSession } from './api'
import { dropDefaultPantry } from './pantry'
import { clearLocalData, getMeta, setMeta } from './db'
import { enqueueAll, startSync, stopSync } from './sync'

export type Auth =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'local' }
  | { status: 'signedIn'; userId: string; email: string }

const LOCAL_KEY = 'mijote:sans-compte'

let auth: Auth = { status: 'loading' }
const listeners = new Set<() => void>()

function set(a: Auth) {
  auth = a
  listeners.forEach((l) => l())
}

const store = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => auth,
}

export function useAuth(): Auth {
  return useSyncExternalStore(store.subscribe, store.get)
}

export const syncAvailable = apiAvailable

interface User {
  id: string
  email: string
}

async function adopt(user: User) {
  if (auth.status === 'signedIn' && auth.userId === user.id) return
  const owner = await getMeta<string>('owner')
  if (owner !== user.id) {
    // Données d'un autre compte sur cet appareil : on repart de zéro.
    if (owner && owner !== 'local') await clearLocalData()
    await setMeta('owner', user.id)
    if (!owner || owner === 'local') {
      await dropEmptyDefaultStore()
      await dropDefaultPantry()
      await enqueueAll()
    }
  }
  localStorage.removeItem(LOCAL_KEY)
  startSync(user.id)
  set({ status: 'signedIn', userId: user.id, email: user.email })
}

/**
 * Le serveur a refusé la session (fermée ailleurs, mot de passe changé) : retour à l'écran de connexion.
 * Les données restent sur l'appareil ; ce qui n'était pas envoyé part à la reconnexion au même compte.
 */
function expire() {
  saveSession(null)
  stopSync()
  set({ status: 'signedOut' })
}

export async function initSession() {
  if (!apiAvailable) {
    await setMeta('owner', (await getMeta('owner')) ?? 'local')
    set({ status: 'local' })
    return
  }
  setUnauthorizedHandler(expire)
  // Session gardée sur l'appareil : on ouvre tout de suite, même hors connexion.
  const s = storedSession()
  if (s) await adopt({ id: s.userId, email: s.email })
  else set(localStorage.getItem(LOCAL_KEY) ? { status: 'local' } : { status: 'signedOut' })
}

const MESSAGES: Record<string, string> = {
  credentials: 'E-mail ou mot de passe incorrect.',
  code: "Ce code n'est pas valable : déjà utilisé, expiré ou mal recopié.",
  exists: 'Un compte existe déjà avec cet e-mail.',
  password: 'Mot de passe trop court : 8 caractères minimum.',
  email: 'Adresse e-mail invalide.',
  rate: "Trop de tentatives. Réessaie dans un quart d'heure.",
  offline: 'Pas de connexion internet.',
  network: 'Le serveur ne répond pas. Réessaie dans un instant.',
}

const message = (e: unknown) =>
  (e instanceof ApiError && MESSAGES[e.code]) || 'Le serveur ne répond pas. Réessaie dans un instant.'

async function open(path: string, body: object): Promise<string | null> {
  try {
    const r = await api<{ token: string; user: User }>(path, { method: 'POST', json: body })
    saveSession({ token: r.token, userId: r.user.id, email: r.user.email })
    await adopt(r.user)
    return null
  } catch (e) {
    return message(e)
  }
}

export function signIn(email: string, password: string): Promise<string | null> {
  return open('auth/login', { email, password })
}

/** Créer un compte avec un code d'invitation, ou choisir un nouveau mot de passe avec un code de remise. */
export function signUp(email: string, password: string, code: string): Promise<string | null> {
  return open('auth/signup', { email, password, code })
}

export async function signOut() {
  // Fermer la session côté serveur ne doit pas bloquer la déconnexion hors ligne.
  void api('auth/logout', { method: 'POST', timeout: 5000 }).catch(() => {})
  saveSession(null)
  stopSync()
  await clearLocalData()
  set({ status: 'signedOut' })
}

export async function continueWithoutAccount() {
  localStorage.setItem(LOCAL_KEY, '1')
  if (!(await getMeta('owner'))) await setMeta('owner', 'local')
  set({ status: 'local' })
}
