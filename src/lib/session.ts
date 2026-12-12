import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { dropEmptyDefaultStore } from './actions'
import { dropDefaultPantry } from './pantry'
import { clearLocalData, getMeta, setMeta } from './db'
import { AUTH_STORAGE_KEY, supabase } from './supabase'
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

export const syncAvailable = supabase !== null

async function adopt(session: Session | null) {
  if (!session) {
    stopSync()
    set(!supabase || localStorage.getItem(LOCAL_KEY) ? { status: 'local' } : { status: 'signedOut' })
    return
  }
  const uid = session.user.id
  if (auth.status === 'signedIn' && auth.userId === uid) return
  const owner = await getMeta<string>('owner')
  if (owner !== uid) {
    // Données d'un autre compte sur cet appareil : on repart de zéro.
    if (owner && owner !== 'local') await clearLocalData()
    await setMeta('owner', uid)
    if (!owner || owner === 'local') {
      await dropEmptyDefaultStore()
      await dropDefaultPantry()
      await enqueueAll()
    }
  }
  localStorage.removeItem(LOCAL_KEY)
  startSync(uid)
  set({ status: 'signedIn', userId: uid, email: session.user.email ?? '' })
}

export async function initSession() {
  if (!supabase) {
    await setMeta('owner', (await getMeta('owner')) ?? 'local')
    set({ status: 'local' })
    return
  }
  // Session gardée sur l'appareil : on ouvre tout de suite, même hors connexion. Sans réseau,
  // Supabase ne peut pas renouveler un jeton expiré et ne rend aucune session : il réessaie
  // seul quand le réseau revient. Seule une vraie déconnexion (SIGNED_OUT) ferme l'accès.
  const known = storedUser()
  if (known && (await getMeta<string>('owner')) === known.userId) {
    startSync(known.userId)
    set({ status: 'signedIn', ...known })
  }
  supabase.auth.onAuthStateChange((event, session) => {
    if (!session && event !== 'SIGNED_OUT' && auth.status === 'signedIn') return
    // Hors du rappel : Supabase déconseille d'appeler son client depuis ce rappel.
    setTimeout(() => void adopt(session), 0)
  })
}

/** Compte de la session enregistrée par Supabase sur l'appareil, lu sans réseau. */
function storedUser(): { userId: string; email: string } | null {
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? 'null')
    return s?.user?.id ? { userId: s.user.id, email: s.user.email ?? '' } : null
  } catch {
    return null
  }
}

const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
  [/already registered|already exists/i, 'Un compte existe déjà avec cet e-mail.'],
  [/password should be at least|weak password/i, 'Mot de passe trop court : 6 caractères minimum.'],
  [/email not confirmed/i, 'Confirme ton adresse avec le lien reçu par e-mail.'],
  [/invalid email|unable to validate email/i, 'Adresse e-mail invalide.'],
  [/rate limit|too many/i, 'Trop de tentatives. Réessaie dans quelques minutes.'],
  [/fetch|network/i, 'Pas de connexion internet.'],
]

function translate(message: string): string {
  return MESSAGES.find(([re]) => re.test(message))?.[1] ?? message
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase!.auth.signInWithPassword({ email, password })
  return error ? translate(error.message) : null
}

/** Renvoie une erreur, « confirm » si un e-mail de confirmation est parti, ou null si connecté. */
export async function signUp(email: string, password: string): Promise<string | null> {
  const { data, error } = await supabase!.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${location.origin}${location.pathname}` },
  })
  if (error) return translate(error.message)
  return data.session ? null : 'confirm'
}

export async function signOut() {
  await supabase?.auth.signOut()
  stopSync()
  await clearLocalData()
  set({ status: 'signedOut' })
}

export async function continueWithoutAccount() {
  localStorage.setItem(LOCAL_KEY, '1')
  if (!(await getMeta('owner'))) await setMeta('owner', 'local')
  set({ status: 'local' })
}
