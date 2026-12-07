import type { RealtimeChannel } from '@supabase/supabase-js'
import { isAwake, onAwakeChange } from './awake'
import { coll, db, getMeta, setMeta } from './db'
import { supabase } from './supabase'
import { COLLECTIONS, type BaseRecord, type Collection } from './types'

/**
 * Synchronisation hors ligne d'abord.
 * L'écran ne lit que la base locale ; chaque écriture entre dans une file d'envoi.
 * Ici : envoi de la file, récupération des changements, temps réel, photos.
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

export const syncState = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => status,
  error: () => lastError,
}

export const isSyncOn = () => userId !== null && supabase !== null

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
  const sb = supabase!
  for (;;) {
    const entries = await db.outbox.limit(200).toArray()
    if (!entries.length) return
    const rows = await Promise.all(
      entries.map(async (e) => {
        const rec = (await coll(e.collection).get(e.id)) as BaseRecord | undefined
        const { deleted, ...data } = rec ?? { id: e.id, updatedAt: Date.now() }
        return { user_id: userId, id: e.id, collection: e.collection, data, deleted: !rec || !!deleted }
      }),
    )
    const { error } = await sb.from('records').upsert(rows, { onConflict: 'user_id,id' })
    if (error) throw new Error(error.message)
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
  updated_at: string
}

async function pull() {
  const sb = supabase!
  const cursorKey = `cursor:${userId}`
  const cursor = await getMeta<string>(cursorKey)
  // 30 s de recouvrement : relire une ligne ne coûte rien, en rater une si.
  let from = cursor ? new Date(Date.parse(cursor) - 30_000).toISOString() : '1970-01-01T00:00:00Z'
  let last = cursor
  for (;;) {
    const { data, error } = await sb
      .from('records')
      .select('id,collection,data,deleted,updated_at')
      .gt('updated_at', from)
      .order('updated_at', { ascending: true })
      .limit(1000)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as Row[]
    if (rows.length) await apply(rows)
    if (rows.length) last = rows[rows.length - 1].updated_at
    if (rows.length < 1000) break
    from = last!
  }
  if (last) await setMeta(cursorKey, last)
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

const photoPath = (id: string) => `${userId}/${id}.webp`

async function uploadPhotos() {
  const sb = supabase!
  const pending = await db.photos.where('uploaded').equals(0).toArray()
  for (const p of pending) {
    const { error } = await sb.storage.from('photos').upload(photoPath(p.id), p.blob, {
      upsert: true,
      contentType: p.blob.type || 'image/webp',
    })
    if (error) throw new Error(error.message)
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
      const { data, error } = await supabase!.storage.from('photos').download(photoPath(id))
      if (!error && data && isAwake()) await db.photos.put({ id, blob: data, uploaded: 1 })
    })().finally(() => inflight.delete(id))
    inflight.set(id, p)
  }
  return p
}

// --- Cycle de vie ---------------------------------------------------------

let channel: RealtimeChannel | null = null
let interval: ReturnType<typeof setInterval> | undefined
let offAwake: (() => void) | undefined

const onOnline = () => requestSync(0)
const onOffline = () => setStatus('offline')
const onAwake = () => {
  if (isAwake()) requestSync(0)
}

export function startSync(uid: string) {
  if (!supabase) return
  userId = uid
  setStatus('idle')
  channel?.unsubscribe()
  channel = supabase
    .channel(`records-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${uid}` }, () =>
      requestSync(250),
    )
    .subscribe((s) => {
      if (s === 'SUBSCRIBED') requestSync(0)
    })
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  offAwake?.()
  offAwake = onAwakeChange(onAwake)
  clearInterval(interval)
  interval = setInterval(() => document.visibilityState === 'visible' && requestSync(0), 120_000)
  requestSync(0)
}

export function stopSync() {
  userId = null
  channel?.unsubscribe()
  channel = null
  clearInterval(interval)
  clearTimeout(timer)
  window.removeEventListener('online', onOnline)
  window.removeEventListener('offline', onOffline)
  offAwake?.()
  offAwake = undefined
  setStatus('off')
}

/** Met toutes les données locales dans la file d'envoi (passage d'un usage sans compte à un compte). */
export async function enqueueAll() {
  for (const c of COLLECTIONS) {
    const all = (await coll(c).toArray()) as BaseRecord[]
    await db.outbox.bulkPut(all.map((r) => ({ key: `${c}:${r.id}`, collection: c, id: r.id, stamp: crypto.randomUUID() })))
  }
  await db.photos.toCollection().modify({ uploaded: 0 })
}

/** Oublie le curseur pour tout relire depuis le serveur. */
export async function resyncAll() {
  if (userId) await db.meta.delete(`cursor:${userId}`)
  requestSync(0)
}
