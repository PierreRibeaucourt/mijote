import type { Ingredient } from './types'
import { matchUnit, readNumber } from './quantity'
import { stripEmojis } from './text'

/** Retire le balisage markdown courant d'une ligne. */
export function cleanInline(s: string): string {
  return s
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=$|[\s.,;:!?)])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

const QTY_WORDS = /^(quelques|plusieurs)\s+/i

type Parsed = Omit<Ingredient, 'id'>

/** « 2 c. à s. » seul, sans nom : sert pour « Huile d'olive : 2 c. à s. ». */
export function parseAmount(s: string): Pick<Parsed, 'qty' | 'qtyMax' | 'unit'> | null {
  const n = readNumber(s.trim())
  if (!n) return null
  let rest = n.rest.trim()
  let qtyMax: number | undefined
  const r = rest.match(/^(?:à|-|–|ou)\s*/i)
  if (r) {
    const n2 = readNumber(rest.slice(r[0].length))
    if (n2) {
      qtyMax = n2.value
      rest = n2.rest.trim()
    }
  }
  let unit: string | undefined
  const u = matchUnit(`${rest} de x`)
  if (u && u.rest.trim() === 'de x') {
    unit = u.unit
    rest = ''
  }
  if (rest.replace(/[.,;)]/g, '').trim()) return null
  return { qty: n.value, qtyMax, unit }
}

/** Découpe une ligne d'ingrédient : quantité, unité, nom, précision. */
export function parseIngredient(raw: string): Parsed {
  let s = cleanInline(stripEmojis(raw))
    .replace(/^[-*•–·+]\s+/, '')
    .replace(/[.;]+$/, '')
    .trim()
  const base: Parsed = { raw: raw.trim(), name: s }
  if (!s) return base

  // « Farine : 200 g » ou « Farine (200 g) »
  if (!readNumber(s)) {
    const colon = s.match(/^([^:]{2,}?)\s*[:–—]\s*(.+)$/)
    const paren = s.match(/^([^(]{2,}?)\s*\(([^)]+)\)$/)
    for (const m of [colon, paren]) {
      if (!m) continue
      const a = parseAmount(m[2])
      if (a) return { ...base, ...a, name: m[1].trim() }
    }
  }

  let qty: number | undefined
  let qtyMax: number | undefined
  let qtyText: string | undefined
  let unit: string | undefined
  const notes: string[] = []

  const qw = s.match(QTY_WORDS)
  if (qw) {
    qtyText = qw[1].toLowerCase()
    s = s.slice(qw[0].length)
  } else {
    const n = readNumber(s)
    if (n) {
      qty = n.value
      s = n.rest.trimStart()
      const r = s.match(/^(?:à|-|–|ou|to)\s*/i)
      if (r) {
        const n2 = readNumber(s.slice(r[0].length))
        if (n2) {
          qtyMax = n2.value
          s = n2.rest.trimStart()
        }
      }
    }
  }

  if (qty !== undefined || qtyText) {
    const u = matchUnit(s)
    if (u) {
      unit = u.unit
      s = u.rest.trimStart()
      const p = s.match(/^\(([^)]*)\)\s*/)
      if (p) {
        notes.push(p[1].trim())
        s = s.slice(p[0].length)
      }
      s = s.replace(/^(?:de\s+|d['’]\s*|des\s+|du\s+|of\s+)/i, '')
    }
  }

  let name = s
  const tp = name.match(/^(.*?)\s*\(([^)]*)\)\s*(.*)$/)
  if (tp && tp[1]) {
    notes.push(tp[2].trim())
    name = `${tp[1]} ${tp[3]}`.trim()
  }
  if (qty !== undefined || unit) {
    const c = name.indexOf(', ')
    if (c > 0) {
      notes.unshift(name.slice(c + 2).trim())
      name = name.slice(0, c)
    }
  }
  name = name.replace(/[.,;:]+$/, '').trim()
  if (!name) return base

  return {
    raw: base.raw,
    qty,
    qtyMax,
    qtyText,
    unit,
    name,
    note: notes.filter(Boolean).join(', ') || undefined,
  }
}
