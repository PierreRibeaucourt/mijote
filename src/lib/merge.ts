import { parseAmount } from './ingredient'
import { addAmounts, formatAmount, type Amount } from './quantity'
import { productKey } from './text'
import type { ItemSource, ListItem, ProductAlias } from './types'

/**
 * Plusieurs lignes de la liste n'en font plus qu'une : celle gardée prend les autres.
 * Les quantités s'additionnent quand les unités le permettent (20 cl + 10 cl, 200 g + 1 kg) ;
 * sinon la quantité en trop passe en précision (« + 1 pot »), pour ne rien perdre.
 * La ligne reste à acheter si l'une des lignes l'était.
 */
export function combineItems(keep: ListItem, others: ListItem[]): ListItem {
  // La quantité de la ligne, puis celles qui ne s'y additionnent pas (« + 2 », « + 1 pot »).
  const amounts: Amount[] = [{ qty: keep.qty, unit: keep.unit }]
  const notes: string[] = []
  const add = (a: Amount) => {
    if (a.qty === undefined && a.unit === undefined) return
    for (let i = 0; i < amounts.length; i++) {
      const sum = addAmounts(amounts[i], a)
      if (sum) {
        amounts[i] = sum
        return
      }
    }
    amounts.push(a)
  }
  const addNote = (n?: string) => {
    for (const part of n?.split(',') ?? []) {
      const p = part.trim()
      const extra = p.startsWith('+') ? parseAmount(p.slice(1)) : null
      if (extra) add(extra)
      else if (p && !notes.some((x) => x.toLowerCase() === p.toLowerCase())) notes.push(p)
    }
  }
  addNote(keep.note)
  let sources: ItemSource[] = [...(keep.sources ?? [])]

  for (const o of others) {
    add({ qty: o.qty, unit: o.unit })
    addNote(o.note)
    for (const s of o.sources ?? []) if (!sources.some((x) => x.recipeId === s.recipeId)) sources = [...sources, s]
  }

  const [amount, ...rest] = amounts
  const extras = rest.map((a) => formatAmount(a)).filter(Boolean).map((a) => `+ ${a}`)
  const all = [keep, ...others]
  const checked = all.every((i) => i.checked)
  return {
    ...keep,
    qty: amount.qty,
    unit: amount.unit,
    note: [...notes, ...extras].join(', ') || undefined,
    sources: sources.length ? sources : undefined,
    aisleId: keep.aisleId ?? others.find((o) => o.aisleId)?.aisleId ?? null,
    checked,
    checkedAt: checked ? Math.max(...all.map((i) => i.checkedAt ?? 0)) || keep.checkedAt : undefined,
  }
}

/** Le nom de la ligne où va un produit, s'il a été fusionné dans un autre ; sinon null. */
export function resolveAlias(name: string, aliases: Map<string, ProductAlias>): string | null {
  let key = productKey(name)
  let into: string | null = null
  for (let hop = 0; hop < 5; hop++) {
    const a = aliases.get(key)
    if (!a || a.deleted) break
    into = a.into
    key = productKey(a.into)
  }
  return into
}

/**
 * Ce qu'il faut retenir après la fusion de produits dans « kept » : chaque nom absorbé y renvoie,
 * ce qui renvoyait vers un nom absorbé renvoie désormais vers « kept », et « kept » ne renvoie
 * plus nulle part (on ne tourne pas en rond).
 */
export function planAliases(
  kept: string,
  absorbed: string[],
  existing: ProductAlias[],
): { put: ProductAlias[]; remove: string[] } {
  const keptKey = productKey(kept)
  const gone = new Set(absorbed.map(productKey).filter((k) => k && k !== keptKey))
  const out = new Map<string, ProductAlias>()
  for (const a of existing) {
    if (!a.deleted && gone.has(productKey(a.into))) out.set(a.id, { ...a, into: kept })
  }
  for (const name of absorbed) {
    const k = productKey(name)
    if (gone.has(k)) out.set(k, { id: k, name, into: kept, updatedAt: 0 })
  }
  const remove = existing.some((a) => a.id === keptKey && !a.deleted) ? [keptKey] : []
  return { put: [...out.values()], remove }
}
