import { ApiError, api, apiAvailable } from './api'
import { isAwake, onAwakeChange } from './awake'
import { coll, db, getMeta, setMeta } from './db'
import { COLLECTIONS, type BaseRecord, type Collection } from './types'

/**
 * Synchronisation hors ligne d'abord.
 * L'écran ne lit que la base locale ; chaque écriture entre dans une file d'envoi.
 * Ici : envoi de la file, récupération des changements, relevé du serveur, photos.
 *
 * Le serveur numérote les écritures de chaque compte (1, 2, 3…) : un appareil retient le dernier
 * numéro reçu et demande la suite. Toutes les quelques secondes, il relève le dernier numéro du
 * serveur ; s'il a bougé, un autre appareil a écrit, et la synchro part.
 */

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error'

let userId: string | null = null
let status: SyncStatus = 'off'
let lastError = ''
const listeners = new Set<() => void>()
const pulledCallbacks = new Set<() => void>()

function setStatus(s: SyncStatus) {
  if (s === status) return
  status = s
  listeners.forEach((l) => l())
}

/** Pendant le passage à ce serveur, la synchro n'a pas commencé mais l'écran montre où on en est. */
export function showSyncStatus(s: 'syncing' | 'offline' | 'error') {
  if (!isSyncOn()) setStatus(s)
}

export const syncState = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => status,
  error: () => lastError,
}

export const isSyncOn = () => userId !== null && apiAvailable

/** Appelé après chaque récupération réussie (ex. créer le premier magasin). */
export function onPulled(cb: () => void): () => void {
  pulledCallbacks.add(cb)
  return () => {
    pulledCallbacks.delete(cb)
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let again = false
let failures = 0

export function requestSync(delay = 400) {
  if (!isSyncOn()) return
  clearTimeout(timer)
  timer = setTimeout(run, delay)
}

async function run() {
  // Une fenêtre endormie ne touche pas à la base : elle se synchronise à son réveil (voir awake.ts).
  if (!isSyncOn() || !isAwake()) return
  if (!navigator.onLine) {
    setStatus('offline')
    // Le retour du réseau relance la synchro ; ce rappel couvre le cas où le navigateur ne le signale pas.
    requestSync(15_000)
    return
  }
  if (running) {
    again = true
    return
  }
  running = true
  setStatus('syncing')
  try {
    await push()
    await pull()
    await uploadPhotos()
    failures = 0
    lastError = ''
    setStatus('idle')
    pulledCallbacks.forEach((cb) => cb())
  } catch (e) {
    failures++
    lastError = e instanceof Error ? e.message : String(e)
    console.warn('Synchro', e)
    setStatus(navigator.onLine ? 'error' : 'offline')
    const wait = [1, 3, 8, 15, 30][Math.min(failures - 1, 4)] * 1000
    requestSync(wait)
  } finally {
    running = false
    if (again) {
      again = false
      requestSync(0)
    }
  }
}

async function push() {
  for (;;) {
    const entries = await db.outbox.limit(200).toArray()
    if (!entries.length) return
    const rows = await Promise.all(
      entries.map(async (e) => {
        const rec = (await coll(e.collection).get(e.id)) as BaseRecord | undefined
        const { deleted, ...data } = rec ?? { id: e.id, updatedAt: Date.now() }
        return { id: e.id, collection: e.collection, data, deleted: !rec || !!deleted, ...(e.merge ? { merge: true } : {}) }
      }),
    )
    await api('push', { method: 'POST', json: { rows }, timeout: 30_000 })
    const tables = COLLECTIONS.map((c) => coll(c))
    await db.transaction('rw', [db.outbox, ...tables], async () => {
      for (const e of entries) {
        const cur = await db.outbox.get(e.key)
        if (!cur || cur.stamp !== e.stamp) continue
        await db.outbox.delete(e.key)
        const t = coll(e.collection)
        const rec = (await t.get(e.id)) as BaseRecord | undefined
        if (rec?.deleted) await t.delete(e.id)
      }
    })
  }
}

interface Row {
  id: string
  collection: string
  data: Record<string, unknown>
  deleted: boolean
  seq: number
}

/** Dernier numéro d'écriture reçu du serveur. */
let cursor = 0

/** Propre à ce serveur : « cursor: » est celui de l'ancien (Supabase), laissé tel quel. */
const cursorKey = () => `seq:${userId}`

async function pull() {
  const key = cursorKey()
  const saved = await getMeta<unknown>(key)
  cursor = typeof saved === 'number' ? saved : 0
  for (;;) {
    const { rows, more } = await api<{ rows: Row[]; more: boolean }>(`pull?since=${cursor}`, { timeout: 30_000 })
    if (!rows.length) break
    await apply(rows)
    cursor = rows[rows.length - 1].seq
    await setMeta(key, cursor)
    if (!more) break
  }
}

async function apply(rows: Row[]) {
  const tables = COLLECTIONS.map((c) => coll(c))
  await db.transaction('rw', [db.outbox, ...tables], async () => {
    for (const row of rows) {
      const c = row.collection as Collection
      if (!COLLECTIONS.includes(c)) continue
      // Une modification locale pas encore envoyée l'emporte.
      if (await db.outbox.get(`${c}:${row.id}`)) continue
      const t = coll(c)
      if (row.deleted) await t.delete(row.id)
      else await t.put({ ...row.data, id: row.id } as never)
    }
  })
}

// --- Photos ----------------------------------------------------------------

async function uploadPhotos() {
  const pending = await db.photos.where('uploaded').equals(0).toArray()
  for (const p of pending) {
    await api(`photos/${p.id}`, { method: 'PUT', body: p.blob, timeout: 60_000 })
    await db.photos.update(p.id, { uploaded: 1 })
  }
}

const inflight = new Map<string, Promise<void>>()

/** Télécharge une photo absente de cet appareil, puis la garde en cache. */
export function fetchPhoto(id: string): Promise<void> {
  if (!isSyncOn() || !navigator.onLine) return Promise.resolve()
  let p = inflight.get(id)
  if (!p) {
    p = (async () => {
      try {
        const blob = await api<Blob>(`photos/${id}`, { as: 'blob', timeout: 60_000 })
        if (isAwake()) await db.photos.put({ id, blob, uploaded: 1 })
      } catch {
        // Photo pas encore arrivée sur le serveur, ou réseau coupé : elle sera redemandée.
      }
    })().finally(() => inflight.delete(id))
    inflight.set(id, p)
  }
  return p
}

// --- Cycle de vie ---------------------------------------------------------

let poller: ReturnType<typeof setInterval> | undefined
let offAwake: (() => void) | undefined
let polling = false

/** Toutes les 4 s, tant que l'app est à l'écran : une requête de quelques octets, sans toucher à la base. */
const POLL_MS = 4000

async function poll() {
  if (!isSyncOn() || !isAwake() || running || polling || document.visibilityState !== 'visible' || !navigator.onLine) return
  polling = true
  try {
    const { seq } = await api<{ seq: number }>('head', { timeout: 10_000 })
    if (seq > cursor) requestSync(0)
  } catch (e) {
    // Une session refusée est traitée par api() ; le reste attend le prochain relevé.
    if (!(e instanceof ApiError)) console.warn('Relevé', e)
  } finally {
    polling = false
  }
}

const onOnline = () => requestSync(0)
const onOffline = () => setStatus('offline')
const onAwake = () => {
  if (isAwake()) requestSync(0)
}

export function startSync(uid: string) {
  if (!apiAvailable) return
  userId = uid
  cursor = 0
  setStatus('idle')
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  offAwake?.()
  offAwake = onAwakeChange(onAwake)
  clearInterval(poller)
  poller = setInterval(() => void poll(), POLL_MS)
  requestSync(0)
}

export function stopSync() {
  userId = null
  clearInterval(poller)
  clearTimeout(timer)
  window.removeEventListener('online', onOnline)
  window.removeEventListener('offline', onOffline)
  offAwake?.()
  offAwake = undefined
  setStatus('off')
}

/**
 * Met toutes les données locales dans la file d'envoi, en mode fusion (passage d'un usage sans compte
 * à un compte, ou de l'ancien serveur à celui-ci) : le serveur garde la version la plus récente.
 */
export async function enqueueAll() {
  for (const c of COLLECTIONS) {
    const all = (await coll(c).toArray()) as BaseRecord[]
    await db.outbox.bulkPut(
      all.map((r) => ({ key: `${c}:${r.id}`, collection: c, id: r.id, stamp: crypto.randomUUID(), merge: 1 as const })),
    )
  }
  await db.photos.toCollection().modify({ uploaded: 0 })
}

/** Oublie le curseur pour tout relire depuis le serveur. */
export async function resyncAll() {
  if (userId) await db.meta.delete(cursorKey())
  requestSync(0)
}
