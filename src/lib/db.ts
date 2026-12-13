import Dexie, { type Table } from 'dexie'
import type { Book, Collection, ListItem, Meal, PantryItem, ProductAisle, ProductAlias, Recipe, RecordMap, Store } from './types'

export interface OutboxEntry {
  key: string
  collection: Collection
  id: string
  /** Change à chaque écriture : une entrée n'est retirée que si elle n'a pas bougé pendant l'envoi. */
  stamp: string
  /** Envoi en bloc de tout l'appareil : le serveur garde la plus récente de sa version et de celle-ci. */
  merge?: 1
}

export interface PhotoRow {
  id: string
  blob: Blob
  uploaded: 0 | 1
}

export interface MetaRow {
  key: string
  value: unknown
}

class MijoteDB extends Dexie {
  declare recipes: Table<Recipe, string>
  declare stores: Table<Store, string>
  declare listItems: Table<ListItem, string>
  declare meals: Table<Meal, string>
  declare productAisles: Table<ProductAisle, string>
  declare pantry: Table<PantryItem, string>
  declare books: Table<Book, string>
  declare aliases: Table<ProductAlias, string>
  declare outbox: Table<OutboxEntry, string>
  declare photos: Table<PhotoRow, string>
  declare meta: Table<MetaRow, string>

  constructor() {
    super('mijote')
    this.version(1).stores({
      recipes: 'id, updatedAt',
      stores: 'id, order',
      listItems: 'id, storeId',
      meals: 'id, weekStart, recipeId',
      productAisles: 'id, storeId',
      outbox: 'key',
      photos: 'id, uploaded',
      meta: 'key',
    })
    this.version(2)
      .stores({ pantry: 'id' })
      .upgrade(async (tx) => {
        // L'ancienne version passait sur ce qu'elle ne connaissait pas : on relit tout le compte.
        await tx
          .table('meta')
          .filter((r: MetaRow) => r.key.startsWith('cursor:'))
          .delete()
      })
    this.version(3)
      .stores({ books: 'id' })
      .upgrade(async (tx) => {
        // Même raison : les carnets reçus par une version qui ne les connaissait pas ont été sautés.
        await tx
          .table('meta')
          .filter((r: MetaRow) => r.key.startsWith('cursor:'))
          .delete()
      })
    this.version(4)
      .stores({ aliases: 'id' })
      .upgrade(async (tx) => {
        // Même raison, pour les fusions retenues dans la liste de courses.
        await tx
          .table('meta')
          .filter((r: MetaRow) => r.key.startsWith('cursor:'))
          .delete()
      })
  }
}

export const db = new MijoteDB()

export function coll<C extends Collection>(c: C): Table<RecordMap[C], string> {
  return db.table(c) as Table<RecordMap[C], string>
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value })
}

export async function clearLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
  })
}

const alive = <T extends { deleted?: boolean }>(r: T) => !r.deleted

export const live = {
  recipes: () => db.recipes.filter(alive).toArray(),
  stores: async () => (await db.stores.filter(alive).toArray()).sort((a, b) => a.order - b.order),
  items: (storeId: string) => db.listItems.where('storeId').equals(storeId).filter(alive).toArray(),
  allItems: () => db.listItems.filter(alive).toArray(),
  meals: (weekStart: string) => db.meals.where('weekStart').equals(weekStart).filter(alive).toArray(),
  productAisles: () => db.productAisles.filter(alive).toArray(),
  /** Le repère « liste de départ déjà posée » n'a pas de nom : il n'apparaît nulle part. */
  pantry: async () =>
    (await db.pantry.filter((p) => alive(p) && !!p.name).toArray()).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  aliases: () => db.aliases.filter(alive).toArray(),
  books: async () => (await db.books.filter(alive).toArray()).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt),
}
