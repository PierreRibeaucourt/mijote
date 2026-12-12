/**
 * Déménagement depuis l'ancien serveur (Supabase) : à utiliser une fois, depuis la nouvelle adresse.
 * L'app se connecte à l'ancien compte avec son e-mail et son mot de passe, recopie tout sur cet
 * appareil, puis la synchro l'envoie au nouveau serveur. Rien n'est effacé côté Supabase.
 */
import { coll, db } from './db'
import { requestSync } from './sync'
import { COLLECTIONS, type BaseRecord, type Collection, type Recipe } from './types'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const legacyAvailable = !!(URL_ && KEY)

export class LegacyError extends Error {}

interface Row {
  id: string
  collection: string
  data: Record<string, unknown>
}

export async function importLegacy(
  email: string,
  password: string,
  progress: (text: string) => void,
): Promise<{ records: number; photos: number }> {
  if (!navigator.onLine) throw new LegacyError('Il faut du réseau pour récupérer les données.')
  // Chargé seulement ici : l'app n'emporte pas le client Supabase.
  const { createClient } = await import('@supabase/supabase-js')
  const sb = createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  progress('Connexion à l’ancien compte…')
  const { data: auth, error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
  if (error || !auth.user) {
    throw new LegacyError(
      /invalid login/i.test(error?.message ?? '') ? 'E-mail ou mot de passe de l’ancien compte incorrect.' : 'L’ancien serveur ne répond pas.',
    )
  }

  try {
    const rows: Row[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await sb
        .from('records')
        .select('id,collection,data')
        .eq('deleted', false)
        .order('id')
        .range(from, from + 999)
      if (e) throw new LegacyError('Lecture de l’ancien compte impossible.')
      rows.push(...((data ?? []) as Row[]))
      progress(`${rows.length} éléments lus…`)
      if (!data || data.length < 1000) break
    }

    // Un objet déjà modifié sur cet appareil depuis le déménagement garde sa version la plus récente.
    let records = 0
    const known = rows.filter((r) => COLLECTIONS.includes(r.collection as Collection))
    const tables = COLLECTIONS.map((c) => coll(c))
    await db.transaction('rw', [db.outbox, ...tables], async () => {
      for (const r of known) {
        const c = r.collection as Collection
        const t = coll(c)
        const rec = { ...r.data, id: r.id } as BaseRecord
        const cur = (await t.get(r.id)) as BaseRecord | undefined
        if (cur && (cur.updatedAt ?? 0) >= (rec.updatedAt ?? 0)) continue
        await t.put(rec as never)
        await db.outbox.put({ key: `${c}:${r.id}`, collection: c, id: r.id, stamp: crypto.randomUUID() })
        records++
      }
    })

    // Les photos des recettes, rangées sur l'ancien serveur dans le dossier du compte.
    const ids = known
      .filter((r) => r.collection === 'recipes')
      .map((r) => (r.data as unknown as Recipe).photoId)
      .filter((id): id is string => !!id)
    let photos = 0
    for (const id of ids) {
      if (await db.photos.get(id)) continue
      progress(`Photos : ${photos + 1} sur ${ids.length}…`)
      const { data } = await sb.storage.from('photos').download(`${auth.user.id}/${id}.webp`)
      if (!data) continue
      await db.photos.put({ id, blob: data, uploaded: 0 })
      photos++
    }
    requestSync(0)
    return { records, photos }
  } finally {
    await sb.auth.signOut({ scope: 'local' }).catch(() => {})
  }
}
