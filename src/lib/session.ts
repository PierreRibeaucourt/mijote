import { useSyncExternalStore } from 'react'
import { dropEmptyDefaultStore } from './actions'
import { ApiError, api, apiAvailable, saveSession, setUnauthorizedHandler, storedSession } from './api'
import { onAwakeChange, isAwake } from './awake'
import { dropDefaultPantry } from './pantry'
import { clearLocalData, getMeta, setMeta } from './db'
import { LegacyRefused, forgetLegacy, legacyAvailable, legacyUser, switchToNewServer, type Opened } from './legacy'
import { enqueueAll, isSyncOn, showSyncStatus, startSync, stopSync } from './sync'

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

/** Les données de l'appareil deviennent celles du compte. */
async function claim(uid: string) {
  const owner = await getMeta<string>('owner')
  if (owner === uid) return
  // Données d'un autre compte sur cet appareil : on repart de zéro.
  if (owner && owner !== 'local') await clearLocalData()
  await setMeta('owner', uid)
  if (!owner || owner === 'local') {
    await dropEmptyDefaultStore()
    await dropDefaultPantry()
    await enqueueAll()
  }
}

async function adopt(user: User) {
  if (auth.status === 'signedIn' && auth.userId === user.id && isSyncOn()) return
  await claim(user.id)
  localStorage.removeItem(LOCAL_KEY)
  startSync(user.id)
  set({ status: 'signedIn', userId: user.id, email: user.email })
}

async function opened(r: Opened) {
  saveSession({ token: r.token, userId: r.user.id, email: r.user.email })
  await adopt(r.user)
}

// --- Passage de l'ancien serveur (Supabase) à celui-ci ----------------------------

let switching = false

/** Attend le retour du réseau, ou un délai, et que l'app soit au premier plan. */
function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let off = () => {}
    const done = () => {
      if (!isAwake()) return
      clearTimeout(t)
      window.removeEventListener('online', done)
      off()
      resolve()
    }
    const t = setTimeout(done, ms)
    window.addEventListener('online', done)
    off = onAwakeChange(done)
  })
}

/**
 * Un appareil encore connecté à l'ancien serveur : l'app s'ouvre aussitôt sur ses données, et le
 * passage se fait en fond, sans rien demander. Sans réseau, il attend ; en cas d'échec, il réessaie.
 * Seul un refus définitif (session Supabase plus valable) ramène à l'écran de connexion.
 */
async function switchOver(user: { userId: string; email: string }) {
  if (switching) return
  switching = true
  set({ status: 'signedIn', ...user })
  try {
    for (let attempt = 0; ; attempt++) {
      if (!isAwake() || !navigator.onLine) {
        showSyncStatus('offline')
        await pause(30_000)
        continue
      }
      showSyncStatus('syncing')
      try {
        await opened(await switchToNewServer())
        return
      } catch (e) {
        if (e instanceof LegacyRefused) {
          console.warn('Passage au nouveau serveur refusé', e.code)
          stopSync()
          set({ status: 'signedOut' })
          return
        }
        console.warn('Passage au nouveau serveur', e)
        showSyncStatus(navigator.onLine ? 'error' : 'offline')
        await pause([5, 15, 30, 60, 120][Math.min(attempt, 4)] * 1000)
      }
    }
  } finally {
    switching = false
  }
}

let reopened = false

/**
 * Le serveur a refusé la session (fermée ailleurs, mot de passe changé). Un appareil qui a encore sa
 * session Supabase en rouvre une sans rien demander (une fois par lancement) ; sinon, retour à l'écran
 * de connexion. Les données restent sur l'appareil ; ce qui n'était pas envoyé part à la reconnexion.
 */
function expire() {
  saveSession(null)
  stopSync()
  const legacy = legacyUser()
  if (!reopened && legacy && auth.status === 'signedIn' && auth.userId === legacy.userId) {
    reopened = true
    void switchOver(legacy)
    return
  }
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
  if (s) return adopt({ id: s.userId, email: s.email })
  // Appareil encore sur l'ancien serveur, avec ses données : il passe sur celui-ci tout seul.
  const legacy = legacyUser()
  if (legacy && (await getMeta<string>('owner')) === legacy.userId) {
    void switchOver(legacy)
    return
  }
  set(localStorage.getItem(LOCAL_KEY) ? { status: 'local' } : { status: 'signedOut' })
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
    await opened(await api<Opened>(path, { method: 'POST', json: body }))
    return null
  } catch (e) {
    return message(e)
  }
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const error = await open('auth/login', { email, password })
  if (error !== MESSAGES.credentials || !legacyAvailable) return error
  // Compte de l'ancien serveur pas encore passé ici (ou passé sans mot de passe) : on le vérifie là-bas.
  try {
    await opened(await switchToNewServer({ login: { email, password }, prepare: claim }))
    return null
  } catch (e) {
    if (e instanceof LegacyRefused) return e.code === 'exists' ? MESSAGES.exists : MESSAGES.credentials
    return message(e)
  }
}

/** Créer un compte avec un code d'invitation, ou choisir un nouveau mot de passe avec un code de remise. */
export function signUp(email: string, password: string, code: string): Promise<string | null> {
  return open('auth/signup', { email, password, code })
}

export async function signOut() {
  // Fermer la session côté serveur ne doit pas bloquer la déconnexion hors ligne.
  void api('auth/logout', { method: 'POST', timeout: 5000 }).catch(() => {})
  saveSession(null)
  forgetLegacy()
  stopSync()
  await clearLocalData()
  set({ status: 'signedOut' })
}

export async function continueWithoutAccount() {
  localStorage.setItem(LOCAL_KEY, '1')
  if (!(await getMeta('owner'))) await setMeta('owner', 'local')
  set({ status: 'local' })
}
