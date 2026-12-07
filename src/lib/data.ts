import { coll, db } from './db'
import { isSyncOn, requestSync } from './sync'
import type { BaseRecord, Collection, RecordMap } from './types'

/** Enregistre des objets et, avec un compte, les met dans la file d'envoi. */
export async function put<C extends Collection>(c: C, ...recs: RecordMap[C][]): Promise<void> {
  if (!recs.length) return
  const now = Date.now()
  const t = coll(c)
  const sync = isSyncOn()
  await db.transaction('rw', t, db.outbox, async () => {
    for (const r of recs) {
      ;(r as BaseRecord).updatedAt = now
      await t.put(r)
      if (sync) await db.outbox.put({ key: `${c}:${r.id}`, collection: c, id: r.id, stamp: crypto.randomUUID() })
    }
  })
  if (sync) requestSync()
}

/** Supprime. Avec un compte, laisse une trace le temps de prévenir les autres appareils. */
export async function remove<C extends Collection>(c: C, ...ids: string[]): Promise<void> {
  if (!ids.length) return
  const t = coll(c)
  const sync = isSyncOn()
  await db.transaction('rw', t, db.outbox, async () => {
    for (const id of ids) {
      if (!sync) {
        await t.delete(id)
        continue
      }
      const cur = await t.get(id)
      if (!cur) continue
      await t.put({ ...cur, deleted: true, updatedAt: Date.now() })
      await db.outbox.put({ key: `${c}:${id}`, collection: c, id, stamp: crypto.randomUUID() })
    }
  })
  if (sync) requestSync()
}
