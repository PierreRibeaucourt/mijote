/**
 * Passage de l'ancien serveur (Supabase) au nouveau (o2switch), sans rien demander à personne.
 *
 * Un appareil encore connecté à Supabase relit une fois son compte là-bas, en lecture seule, et le
 * fusionne avec ce qu'il a déjà : pour chaque objet, la version la plus récente gagne. Le nouveau
 * serveur ouvre ensuite une session sur présentation de la session Supabase (Supabase lui confirme
 * de quel compte il s'agit). Enfin tout part par la synchro, en mode fusion : là aussi, le serveur
 * garde objet par objet la version la plus récente, d'où que viennent les appareils.
 *
 * Rien n'est jamais écrit ni effacé chez Supabase, et la session Supabase reste sur l'appareil :
 * si la nouvelle session se perd, elle se rouvre de la même façon, toujours sans rien demander.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { ApiError, api } from './api'
import { coll, db, getMeta, setMeta } from './db'
import { enqueueAll } from './sync'
import { COLLECTIONS, type BaseRecord, type Collection } from './types'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const legacyAvailable = !!(URL_ && KEY)

/** Où l'ancienne app gardait la session Supabase (valeur par défaut du client Supabase). */
const AUTH_KEY = URL_ ? `sb-${new URL(URL_).hostname.split('.')[0]}-auth-token` : ''

/** Marque, sur l'appareil, que son contenu Supabase a déjà été repris (pour ce compte). */
const DONE_KEY = 'legacy:done'

/** Le compte de la session Supabase gardée sur l'appareil, lu sans réseau. */
export function legacyUser(): { userId: string; email: string } | null {
  if (!legacyAvailable) return null
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null')
    return s?.user?.id ? { userId: s.user.id, email: s.user.email ?? '' } : null
  } catch {
    return null
  }
}

/** Déconnexion voulue : l'appareil ne se reconnecte plus tout seul. */
export function forgetLegacy() {
  if (AUTH_KEY) localStorage.removeItem(AUTH_KEY)
}

/**
 * Refus définitif : session Supabase plus valable, mot de passe faux, compte non reconnu.
 * Il faudra se connecter avec son e-mail et son mot de passe. (Le reste : on réessaie plus tard.)
 */
export class LegacyRefused extends Error {
  constructor(public code: 'credentials' | 'session' | 'exists') {
    super(code)
  }
}

const transient = () => new ApiError(0, navigator.onLine ? 'network' : 'offline')

/** Sur mobile, une requête peut rester sans réponse plusieurs minutes : on l'abandonne. */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const timeout = AbortSignal.timeout(href.includes('/storage/v1/') ? 60_000 : 30_000)
  const own = init?.signal
  return fetch(input, { ...init, signal: own && 'any' in AbortSignal ? AbortSignal.any([own, timeout]) : timeout })
}

async function client(): Promise<SupabaseClient> {
  // Chargé seulement ici : une fois le passage fait, l'app n'en a plus besoin.
  const { createClient } = await import('@supabase/supabase-js')
  return createClient(URL_!, KEY!, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithTimeout },
  })
}

interface Row {
  id: string
  collection: string
  data: Record<string, unknown>
  deleted: boolean
}

/** Tout le compte Supabase, suppressions comprises (pour ne rien faire revivre). */
async function readAll(sb: SupabaseClient, progress: (t: string) => void): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from('records')
      .select('id,collection,data,deleted')
      .order('id')
      .range(from, from + 999)
    if (error) throw transient()
    rows.push(...((data ?? []) as Row[]))
    progress(`${rows.length} éléments lus…`)
    if (!data || data.length < 1000) return rows
  }
}

/**
 * Sur l'appareil, chaque objet prend la version la plus récente des deux. Une suppression faite
 * chez Supabase entre aussi, comme objet supprimé en attente d'envoi : le nouveau serveur l'apprend,
 * et un appareil passé plus tôt ne fait pas revivre l'objet.
 */
async function mergeLocal(rows: Row[]) {
  const known = rows.filter((r) => COLLECTIONS.includes(r.collection as Collection))
  const tables = COLLECTIONS.map((c) => coll(c))
  await db.transaction('rw', tables, async () => {
    for (const r of known) {
      const t = coll(r.collection as Collection)
      const cur = (await t.get(r.id)) as BaseRecord | undefined
      const at = typeof r.data.updatedAt === 'number' ? r.data.updatedAt : 0
      if (cur && (cur.updatedAt ?? 0) >= at) continue
      await t.put({ ...r.data, id: r.id, ...(r.deleted ? { deleted: true } : {}) } as never)
    }
  })
}

/** Les photos des recettes absentes de l'appareil, rangées chez Supabase dans le dossier du compte. */
async function fetchPhotos(sb: SupabaseClient, uid: string, progress: (t: string) => void) {
  const recipes = await db.recipes.toArray()
  const ids = [...new Set(recipes.filter((r) => !r.deleted && r.photoId).map((r) => r.photoId!))]
  let n = 0
  for (const id of ids) {
    n++
    if (await db.photos.get(id)) continue
    progress(`Photos : ${n} sur ${ids.length}…`)
    const { data, error } = await sb.storage.from('photos').download(`${uid}/${id}.webp`)
    if (data) await db.photos.put({ id, blob: data, uploaded: 0 })
    // Photo jamais arrivée là-bas : rien à reprendre. Réseau coupé : on recommencera.
    else if (!(error?.name === 'StorageApiError' && [400, 404].includes((error as { status?: number }).status ?? 0))) throw transient()
  }
}

async function supabaseSession(sb: SupabaseClient, login?: { email: string; password: string }): Promise<Session> {
  if (login) {
    const { data, error } = await sb.auth.signInWithPassword({ email: login.email.trim(), password: login.password })
    if (data.session) return data.session
    if (error?.name === 'AuthRetryableFetchError') throw transient()
    throw new LegacyRefused('credentials')
  }
  // Renouvelle au besoin le jeton, et garde le nouveau sur l'appareil.
  const { data, error } = await sb.auth.getSession()
  if (data.session) return data.session
  if (error?.name === 'AuthRetryableFetchError') throw transient()
  throw new LegacyRefused('session')
}

export interface Opened {
  token: string
  user: { id: string; email: string }
}

/**
 * Ouvre une session sur le nouveau serveur à partir de la session Supabase de l'appareil, ou d'un
 * e-mail et d'un mot de passe de l'ancien compte. La première fois, reprend aussi les données.
 * prepare : appelé avec l'identifiant du compte avant de toucher aux données de l'appareil.
 */
export async function switchToNewServer({
  login,
  prepare,
  progress = () => {},
}: {
  login?: { email: string; password: string }
  prepare?: (uid: string) => Promise<void>
  progress?: (text: string) => void
} = {}): Promise<Opened> {
  if (!legacyAvailable) throw new LegacyRefused('session')
  if (!navigator.onLine) throw transient()
  const sb = await client()
  const session = await supabaseSession(sb, login)
  const uid = session.user.id
  await prepare?.(uid)

  const first = (await getMeta<string>(DONE_KEY)) !== uid
  if (first) {
    progress('Lecture de l’ancien serveur…')
    await mergeLocal(await readAll(sb, progress))
    await fetchPhotos(sb, uid, progress)
  }

  let opened: Opened
  try {
    opened = await api<Opened>('auth/legacy', {
      method: 'POST',
      json: { access_token: session.access_token, ...(login ? { password: login.password } : {}) },
      timeout: 30_000,
    })
  } catch (e) {
    if (e instanceof ApiError && e.code === 'exists') throw new LegacyRefused('exists')
    if (e instanceof ApiError && (e.code === 'credentials' || e.code === 'legacy')) throw new LegacyRefused(login ? 'credentials' : 'session')
    throw e
  }
  if (opened.user.id !== uid) throw new LegacyRefused('exists')

  if (first) {
    // Tout le contenu de l'appareil part au serveur, qui garde la version la plus récente de chaque objet.
    await enqueueAll()
    await setMeta(DONE_KEY, uid)
  }
  return opened
}
