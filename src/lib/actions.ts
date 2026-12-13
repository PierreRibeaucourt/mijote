import { defaultAisles, guessAisle } from './aisles'
import { db, live } from './db'
import { put, remove } from './data'
import { combineItems, planAliases, resolveAlias } from './merge'
import { ensurePantry } from './pantry'
import { addAmounts, scaleAmount } from './quantity'
import type { ParsedRecipe } from './recipeParser'
import { capitalize, productKey, uid } from './text'
import type { Aisle, Book, ItemSource, ListItem, Meal, Nutrition, ProductAisle, ProductAlias, Recipe, Slot, Store } from './types'

// --- Magasins ---------------------------------------------------------------

let ensuring: Promise<void> | null = null

/** Il faut au moins un magasin pour avoir une liste. */
const DEFAULT_STORE = 'Supermarché'

export function ensureDefaults(): Promise<void> {
  ensuring ??= (async () => {
    const count = await db.stores.filter((s) => !s.deleted).count()
    if (count === 0) {
      await put('stores', { id: uid(), name: DEFAULT_STORE, order: 0, aisles: defaultAisles(), updatedAt: 0 })
    }
    await ensurePantry()
  })().finally(() => {
    ensuring = null
  })
  return ensuring
}

/**
 * Avant de rejoindre un compte depuis un usage sans compte : la liste créée d'office,
 * restée vide, ne part pas. Sinon chaque appareil ajouterait la sienne au compte.
 */
export async function dropEmptyDefaultStore() {
  const stores = await db.stores.filter((s) => !s.deleted && s.name === DEFAULT_STORE).toArray()
  for (const s of stores) {
    if (!(await db.listItems.where('storeId').equals(s.id).count())) await db.stores.delete(s.id)
  }
}

export async function createStore(name: string): Promise<Store> {
  const stores = await live.stores()
  const store: Store = {
    id: uid(),
    name: name.trim() || 'Magasin',
    order: (stores.at(-1)?.order ?? 0) + 1,
    aisles: defaultAisles(),
    updatedAt: 0,
  }
  await put('stores', store)
  return store
}

export async function saveStore(store: Store, changes: Partial<Pick<Store, 'name' | 'aisles' | 'order'>>) {
  await put('stores', { ...store, ...changes })
}

export async function reorderStores(stores: Store[]) {
  await put('stores', ...stores.map((s, i) => ({ ...s, order: i })))
}

export async function deleteStore(store: Store) {
  const items = await live.items(store.id)
  const mem = (await live.productAisles()).filter((p) => p.storeId === store.id)
  await remove('listItems', ...items.map((i) => i.id))
  await remove('productAisles', ...mem.map((m) => m.id))
  await remove('stores', store.id)
}

export function newAisle(name: string): Aisle {
  return { id: uid(), name: name.trim() }
}

// --- Liste de courses -------------------------------------------------------

export interface ListEntry {
  name: string
  qty?: number
  unit?: string
  note?: string
  source?: ItemSource
}

const memKey = (storeId: string, name: string) => `${storeId}:${productKey(name)}`

function remember(storeId: string, name: string, aisleId: string | null): ProductAisle {
  return {
    id: memKey(storeId, name),
    storeId,
    key: productKey(name),
    name,
    aisleId,
    usedAt: Date.now(),
    updatedAt: 0,
  }
}

function mergeSources(a: ItemSource[] = [], b?: ItemSource): ItemSource[] | undefined {
  if (!b) return a.length ? a : undefined
  return a.some((s) => s.recipeId === b.recipeId) ? a : [...a, b]
}

export interface Added {
  /** Les lignes touchées. */
  ids: string[]
  /** Les produits partis sur la ligne où on les avait fusionnés. */
  redirected: { from: string; into: string }[]
}

/**
 * Ajoute des articles à la liste d'un magasin.
 * Un produit déjà présent voit sa quantité augmenter au lieu d'être dupliqué ;
 * un produit fusionné un jour dans un autre va sur la ligne de celui-ci.
 */
export async function addToList(storeId: string, entries: ListEntry[]): Promise<Added> {
  const store = await db.stores.get(storeId)
  if (!store) return { ids: [], redirected: [] }
  const items = await live.items(storeId)
  const aliases = new Map((await live.aliases()).map((a) => [a.id, a]))
  const redirected: Added['redirected'] = []
  const memory = new Map((await live.productAisles()).map((p) => [p.id, p]))
  const touched = new Map<string, ListItem>()
  const mem = new Map<string, ProductAisle>()
  const now = Date.now()

  for (const e of entries) {
    const into = resolveAlias(e.name, aliases)
    if (into && !redirected.some((r) => productKey(r.from) === productKey(e.name))) redirected.push({ from: e.name.trim(), into })
    const name = (into ?? e.name).trim()
    const key = productKey(name)
    if (!key) continue
    const same = items.filter((i) => productKey(i.name) === key)
    const open = same.find((i) => !i.checked)
    let item: ListItem | undefined

    if (open) {
      // Une seule ligne par produit : ce qui ne s'additionne pas passe en précision (« + 2 »).
      const sum = addAmounts(open, e)
      item = sum
        ? { ...open, qty: sum.qty, unit: sum.unit, sources: mergeSources(open.sources, e.source) }
        : combineItems(open, [{ ...open, qty: e.qty, unit: e.unit, note: e.note, sources: e.source ? [e.source] : undefined }])
    } else if (same.length) {
      const done = same[0]
      item = {
        ...done,
        checked: false,
        checkedAt: undefined,
        qty: e.qty,
        unit: e.unit,
        note: e.note,
        sources: e.source ? [e.source] : undefined,
      }
    }

    if (!item) {
      const aisleId = guessAisle(store, name, memory)
      const inAisle = items.filter((i) => i.aisleId === aisleId)
      item = {
        id: uid(),
        storeId,
        aisleId,
        name,
        qty: e.qty,
        unit: e.unit,
        note: e.note,
        checked: false,
        order: Math.max(0, ...inAisle.map((i) => i.order + 1)),
        sources: e.source ? [e.source] : undefined,
        createdAt: now,
        updatedAt: 0,
      }
      items.push(item)
    } else {
      items[items.findIndex((i) => i.id === item!.id)] = item
    }
    touched.set(item.id, item)
    const m = remember(storeId, name, item.aisleId)
    mem.set(m.id, m)
  }

  await put('listItems', ...touched.values())
  await put('productAisles', ...mem.values())
  return { ids: [...touched.keys()], redirected }
}

/** « crème légère sur la ligne Crème », pour la notice après un ajout. */
export function redirectedText(r: Added['redirected']): string {
  if (!r.length) return ''
  if (r.length === 1) return `${r[0].from} sur la ligne ${capitalize(r[0].into)}`
  return `${r.length} produits sur leurs lignes fusionnées`
}

export async function toggleItem(item: ListItem) {
  await put('listItems', { ...item, checked: !item.checked, checkedAt: item.checked ? undefined : Date.now() })
}

export async function updateItem(item: ListItem, changes: Partial<ListItem>) {
  const next = { ...item, ...changes }
  await put('listItems', next)
  if (changes.aisleId !== undefined || changes.name !== undefined) {
    await put('productAisles', remember(item.storeId, next.name, next.aisleId))
  }
}

/**
 * Fusionne des lignes de la liste en une seule, sous le nom choisi : la première garde sa place.
 * La fusion est retenue : ces produits iront ensuite d'eux-mêmes sur cette ligne.
 * Renvoie de quoi tout remettre comme avant (« Annuler »).
 */
export async function mergeItems(keep: ListItem, others: ListItem[], name = keep.name): Promise<() => Promise<void>> {
  const before = [keep, ...others]
  const merged = combineItems({ ...keep, name: name.trim() || keep.name }, others)
  await put('listItems', merged)
  await remove('listItems', ...others.map((o) => o.id))
  await put('productAisles', remember(merged.storeId, merged.name, merged.aisleId))
  const forget = await rememberMerge(merged.name, before.map((i) => i.name))
  return async () => {
    await restoreItems(before)
    await forget()
  }
}

/**
 * Enregistre la fiche d'un article. S'il porte le nom d'une autre ligne de la liste
 * (même produit, pas encore acheté ou déjà acheté comme lui), il ne fait plus qu'un avec elle.
 * Renvoie de quoi annuler quand il y a eu fusion.
 */
export async function saveItem(item: ListItem, changes: Partial<ListItem>): Promise<(() => Promise<void>) | null> {
  const next = { ...item, ...changes }
  const key = productKey(next.name)
  // Même sans changer de nom (« Champignons » devenu « Champignon ») : deux lignes du même produit n'en font qu'une.
  if (key) {
    const twins = (await live.items(item.storeId)).filter(
      (i) => i.id !== item.id && i.checked === item.checked && productKey(i.name) === key,
    )
    if (twins.length) {
      // La ligne existante garde sa place ; le rayon choisi dans la fiche l'emporte s'il a changé.
      const [first, ...rest] = twins
      const aisleId = changes.aisleId !== undefined && changes.aisleId !== item.aisleId ? changes.aisleId : first.aisleId
      // L'article garde son ancien nom dans la fusion : c'est lui qu'il faut retenir.
      const undo = await mergeItems({ ...first, aisleId }, [...rest, { ...next, name: item.name }], next.name)
      return async () => {
        await undo()
        await restoreItems([item, ...twins])
      }
    }
  }
  await updateItem(item, changes)
  return null
}

/** Retient une fusion. Renvoie de quoi l'oublier. */
async function rememberMerge(kept: string, names: string[]): Promise<() => Promise<void>> {
  const existing = await db.aliases.toArray()
  const plan = planAliases(kept, names, existing)
  const touched = [...plan.put.map((a) => a.id), ...plan.remove]
  const prev = existing.filter((a) => touched.includes(a.id) && !a.deleted)
  await put('aliases', ...plan.put)
  await remove('aliases', ...plan.remove)
  return async () => {
    await remove('aliases', ...touched.filter((id) => !prev.some((a) => a.id === id)))
    await put('aliases', ...prev)
  }
}

/** Les produits qui vont d'eux-mêmes sur une ligne, parce qu'on les y a fusionnés. */
export async function mergedInto(name: string): Promise<ProductAlias[]> {
  const key = productKey(name)
  return (await live.aliases()).filter((a) => productKey(a.into) === key)
}

/** Oublie une fusion retenue : ce produit retrouvera sa propre ligne. */
export async function forgetAlias(id: string) {
  await remove('aliases', id)
}

export async function restoreAlias(a: ProductAlias) {
  await put('aliases', { ...a, deleted: undefined })
}

export async function deleteItems(...ids: string[]) {
  await remove('listItems', ...ids)
}

/** Remet des lignes supprimées (bouton « Annuler »). */
export async function restoreItems(items: ListItem[]) {
  await put('listItems', ...items.map((i) => ({ ...i, deleted: undefined })))
}

/** Coche ou décoche toute la liste. Renvoie les articles tels qu'ils étaient, pour « Annuler ». */
export async function checkAll(storeId: string, on: boolean): Promise<ListItem[]> {
  const before = (await live.items(storeId)).filter((i) => i.checked !== on)
  const now = Date.now()
  await put('listItems', ...before.map((i) => ({ ...i, checked: on, checkedAt: on ? now : undefined })))
  return before
}

/** Retire les articles cochés, ou toute la liste. Renvoie ce qui a été retiré, pour « Annuler ». */
export async function clearItems(storeId: string, all = false): Promise<ListItem[]> {
  const gone = (await live.items(storeId)).filter((i) => all || i.checked)
  await remove('listItems', ...gone.map((i) => i.id))
  return gone
}

export type FlatRow = { kind: 'aisle'; aisleId: string | null } | { kind: 'item'; item: ListItem }

/**
 * Nouvel ordre après un glisser-déposer dans la liste à plat (en-têtes de rayon + articles).
 * Chaque article prend le rayon de l'en-tête au-dessus de lui.
 */
export async function applyOrder(rows: FlatRow[]) {
  let aisle: string | null = null
  let order = 0
  const changed: ListItem[] = []
  const moved: ListItem[] = []
  for (const r of rows) {
    if (r.kind === 'aisle') {
      aisle = r.aisleId
      order = 0
      continue
    }
    const it = r.item
    if (it.aisleId !== aisle || it.order !== order) {
      const next = { ...it, aisleId: aisle, order }
      changed.push(next)
      if (it.aisleId !== aisle) moved.push(next)
    }
    order++
  }
  await put('listItems', ...changed)
  await put('productAisles', ...moved.map((i) => remember(i.storeId, i.name, i.aisleId)))
}

// --- Recettes -----------------------------------------------------------------

export function recipeFromParsed(p: ParsedRecipe, base?: Partial<Recipe>): Recipe {
  const now = Date.now()
  return {
    id: base?.id ?? uid(),
    createdAt: base?.createdAt ?? now,
    updatedAt: 0,
    photoId: base?.photoId,
    notes: base?.notes,
    title: p.title,
    description: p.description,
    servings: p.servings ?? base?.servings ?? 4,
    prepMinutes: p.prepMinutes,
    cookMinutes: p.cookMinutes,
    restMinutes: p.restMinutes,
    ingredientGroups: p.ingredientGroups,
    steps: p.steps,
    tips: p.tips.length ? p.tips : undefined,
    source: p.source ?? base?.source,
    bookIds: base?.bookIds,
    nutrition: base?.nutrition,
  }
}

export async function saveRecipe(r: Recipe) {
  // Une recette ajoutée depuis un carnet ouvert y est rangée d'office.
  const book = takePendingBook()
  if (book && !r.bookIds?.includes(book) && !(await db.recipes.get(r.id))) r = { ...r, bookIds: [...(r.bookIds ?? []), book] }
  await put('recipes', r)
}

// --- Carnets ----------------------------------------------------------------

const PENDING_BOOK = 'mijote:carnet'

/**
 * Carnet ouvert au moment de toucher « Ajouter ». Retenu une demi-heure au plus :
 * une recette partagée bien plus tard depuis une autre app n'y atterrit pas.
 */
export function setPendingBook(id: string | null) {
  if (id) sessionStorage.setItem(PENDING_BOOK, JSON.stringify({ id, at: Date.now() }))
  else sessionStorage.removeItem(PENDING_BOOK)
}

function takePendingBook(): string | undefined {
  const raw = sessionStorage.getItem(PENDING_BOOK)
  sessionStorage.removeItem(PENDING_BOOK)
  if (!raw) return undefined
  try {
    const { id, at } = JSON.parse(raw) as { id: string; at: number }
    return Date.now() - at < 30 * 60_000 ? id : undefined
  } catch {
    return undefined
  }
}

export async function createBook(name: string): Promise<Book> {
  const books = await live.books()
  const book: Book = {
    id: uid(),
    name: name.trim(),
    order: (books.at(-1)?.order ?? -1) + 1,
    createdAt: Date.now(),
    updatedAt: 0,
  }
  await put('books', book)
  return book
}

export async function renameBook(book: Book, name: string) {
  if (name.trim()) await put('books', { ...book, name: name.trim() })
}

/** Le carnet disparaît ; ses recettes restent, dans leurs autres carnets ou nulle part. */
export async function deleteBook(book: Book) {
  const inside = (await live.recipes()).filter((r) => r.bookIds?.includes(book.id))
  await put('recipes', ...inside.map((r) => ({ ...r, bookIds: r.bookIds!.filter((b) => b !== book.id) })))
  await remove('books', book.id)
}

/** Nouvel ordre des carnets sur l'étagère : seuls ceux qui changent de place sont réécrits. */
export async function reorderBooks(books: Book[]) {
  await put('books', ...books.flatMap((b, i) => (b.order === i ? [] : [{ ...b, order: i }])))
}

/** Change la couverture d'un carnet, relu juste avant pour ne rien écraser. */
export async function setBookCover(id: string, changes: Pick<Book, 'cover'> & Partial<Pick<Book, 'coverRecipeId' | 'coverPhotoId'>>) {
  const book = await db.books.get(id)
  if (book && !book.deleted) await put('books', { ...book, ...changes })
}

export async function toggleRecipeBook(recipe: Recipe, bookId: string, on: boolean) {
  const ids = (recipe.bookIds ?? []).filter((b) => b !== bookId)
  await put('recipes', { ...recipe, bookIds: on ? [...ids, bookId] : ids })
}

/** Remplit un carnet d'un coup : seules les recettes dont l'appartenance change sont réécrites. */
export async function setBookRecipes(bookId: string, recipeIds: Set<string>) {
  const changed: Recipe[] = []
  for (const r of await live.recipes()) {
    const was = !!r.bookIds?.includes(bookId)
    const now = recipeIds.has(r.id)
    if (was === now) continue
    const ids = (r.bookIds ?? []).filter((b) => b !== bookId)
    changed.push({ ...r, bookIds: now ? [...ids, bookId] : ids })
  }
  await put('recipes', ...changed)
}

/** Relue juste avant l'écriture : une modification faite pendant le calcul n'est pas perdue. */
export async function setNutrition(id: string, nutrition: Nutrition) {
  const r = await db.recipes.get(id)
  if (r && !r.deleted) await put('recipes', { ...r, nutrition })
}

/** Pose l'image sur une recette qui n'en a pas : une photo ajoutée entre-temps n'est jamais remplacée. */
export async function attachPhoto(recipeId: string, photoId: string) {
  const r = await db.recipes.get(recipeId)
  if (r && !r.deleted && !r.photoId) await put('recipes', { ...r, photoId })
}

export async function deleteRecipe(r: Recipe) {
  const meals = await db.meals.where('recipeId').equals(r.id).filter((m) => !m.deleted).toArray()
  await put('meals', ...meals.map((m) => ({ ...m, recipeId: undefined })))
  await remove('recipes', r.id)
  if (r.photoId) await db.photos.delete(r.photoId)
}

export async function duplicateRecipe(r: Recipe): Promise<Recipe> {
  const copy: Recipe = {
    ...structuredClone(r),
    id: uid(),
    title: `${r.title} (copie)`,
    createdAt: Date.now(),
  }
  await put('recipes', copy)
  return copy
}

/** Compresse une photo (WebP, 1 280 px max) et la garde sur l'appareil en attendant l'envoi. */
export async function storePhoto(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Image illisible'))), 'image/webp', 0.82),
  )
  const id = uid()
  await db.photos.put({ id, blob, uploaded: 0 })
  return id
}

/** Ingrédients choisis d'une recette, mis à l'échelle, prêts pour la liste. */
export function recipeEntries(r: Recipe, servings: number, only?: Set<string>): ListEntry[] {
  const factor = servings / (r.servings || servings)
  const out: ListEntry[] = []
  for (const g of r.ingredientGroups) {
    for (const i of g.items) {
      if (only && !only.has(i.id)) continue
      const a = scaleAmount({ qty: i.qtyMax ?? i.qty, unit: i.unit }, factor)
      out.push({ name: i.name, qty: a.qty, unit: a.unit, source: { recipeId: r.id, title: r.title } })
    }
  }
  return out
}

// --- Repas ------------------------------------------------------------------

export async function addMeal(fields: {
  weekStart: string
  date: string | null
  slot: Slot | null
  title: string
  recipeId?: string
  servings?: number
}): Promise<Meal> {
  const week = await live.meals(fields.weekStart)
  // Posée sur un créneau, une recette qui attendait dans « À caser » cette semaine en sort :
  // c'est ce repas-là qu'on déplace (il garde sa note et ses parts), pas un doublon.
  if (fields.date) {
    const title = productKey(fields.title)
    const waiting = week
      .filter((m) => m.date === null)
      .sort((a, b) => a.order - b.order)
      .find((m) => (fields.recipeId ? m.recipeId === fields.recipeId : false) || (!m.recipeId && productKey(m.title) === title))
    if (waiting) {
      const moved = { ...waiting, recipeId: waiting.recipeId ?? fields.recipeId, servings: waiting.servings ?? fields.servings }
      await moveMeal(moved, fields.weekStart, fields.date, fields.slot)
      return { ...moved, date: fields.date, slot: fields.slot }
    }
  }
  const siblings = week.filter((m) => m.date === fields.date && m.slot === fields.slot)
  const meal: Meal = {
    id: uid(),
    ...fields,
    title: fields.title.trim(),
    order: Math.max(0, ...siblings.map((m) => m.order + 1)),
    createdAt: Date.now(),
    updatedAt: 0,
  }
  await put('meals', meal)
  return meal
}

export async function moveMeal(meal: Meal, weekStart: string, date: string | null, slot: Slot | null) {
  if (meal.date === date && meal.slot === slot && meal.weekStart === weekStart) return
  const siblings = (await live.meals(weekStart)).filter((m) => m.date === date && m.slot === slot)
  await put('meals', { ...meal, weekStart, date, slot, order: Math.max(0, ...siblings.map((m) => m.order + 1)) })
}

export async function updateMeal(meal: Meal, changes: Partial<Meal>) {
  await put('meals', { ...meal, ...changes })
}

export async function deleteMeal(meal: Meal) {
  await remove('meals', meal.id)
}

export async function restoreMeal(meal: Meal) {
  await put('meals', { ...meal, deleted: undefined })
}
