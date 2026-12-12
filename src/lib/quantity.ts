import { inflect, withDe } from './text'

type Kind = 'mass' | 'volume' | 'other'

interface UnitDef {
  canon: string
  plural?: string
  kind: Kind
  /** Facteur vers la base (g ou ml). */
  factor?: number
  /** Unité abrégée : pas besoin de « de » derrière (« 200 g farine »). */
  short: boolean
  aliases: string[]
}

const DEFS: UnitDef[] = [
  { canon: 'g', kind: 'mass', factor: 1, short: true, aliases: ['g', 'gr', 'grs', 'gramme', 'grammes', 'grams', 'gram'] },
  { canon: 'kg', kind: 'mass', factor: 1000, short: true, aliases: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes'] },
  { canon: 'mg', kind: 'mass', factor: 0.001, short: true, aliases: ['mg'] },
  { canon: 'ml', kind: 'volume', factor: 1, short: true, aliases: ['ml', 'millilitre', 'millilitres'] },
  { canon: 'cl', kind: 'volume', factor: 10, short: true, aliases: ['cl', 'centilitre', 'centilitres'] },
  { canon: 'dl', kind: 'volume', factor: 100, short: true, aliases: ['dl', 'décilitre', 'décilitres', 'decilitre', 'decilitres'] },
  { canon: 'l', kind: 'volume', factor: 1000, short: true, aliases: ['l', 'litre', 'litres', 'liter', 'liters', 'litre(s)'] },
  {
    canon: 'c. à s.',
    kind: 'other',
    short: true,
    aliases: [
      'cuillères à soupe', 'cuillère à soupe', 'cuilleres a soupe', 'cuillere a soupe', 'cuillerées à soupe',
      'cuillerée à soupe', 'cuil. à soupe', 'c. à soupe', 'c.à soupe', 'c. à s.', 'c.à.s.', 'c. à s', 'c.à.s',
      'c à s', 'c.a.s', 'càs', 'cas', 'cs', 'c.s.', 'c. s.', 'tablespoons', 'tablespoon', 'tbsp', 'tbs',
    ],
  },
  {
    canon: 'c. à c.',
    kind: 'other',
    short: true,
    aliases: [
      'cuillères à café', 'cuillère à café', 'cuilleres a cafe', 'cuillere a cafe', 'cuillerées à café',
      'cuillerée à café', 'cuil. à café', 'c. à café', 'c.à café', 'cuillère à thé', 'c. à c.', 'c.à.c.', 'c. à c',
      'c.à.c', 'c à c', 'c.a.c', 'càc', 'cac', 'cc', 'c.c.', 'c. c.', 'teaspoons', 'teaspoon', 'tsp',
    ],
  },
  { canon: 'cup', plural: 'cups', kind: 'other', short: true, aliases: ['cups', 'cup'] },
]

const WORD_UNITS: [string, string, string[]][] = [
  // [singulier, pluriel, autres graphies]
  ['pincée', 'pincées', ['pincee', 'pincees', 'pinches', 'pinch']],
  ['sachet', 'sachets', []],
  ['tranche', 'tranches', ['slices', 'slice']],
  ['gousse', 'gousses', ['cloves', 'clove']],
  ['botte', 'bottes', []],
  ['brin', 'brins', []],
  ['branche', 'branches', []],
  ['feuille', 'feuilles', []],
  ['boîte', 'boîtes', ['boite', 'boites']],
  ['pot', 'pots', []],
  ['verre', 'verres', []],
  ['tasse', 'tasses', []],
  ['bol', 'bols', []],
  ['poignée', 'poignées', ['poignee', 'poignees']],
  ['cube', 'cubes', []],
  ['zeste', 'zestes', []],
  ['rouleau', 'rouleaux', []],
  ['paquet', 'paquets', []],
  ['barquette', 'barquettes', []],
  ['bouquet', 'bouquets', []],
  ['tige', 'tiges', []],
  ['filet', 'filets', []],
  ['morceau', 'morceaux', []],
  ['carré', 'carrés', ['carre', 'carres']],
  ['tablette', 'tablettes', []],
  ['bâton', 'bâtons', ['baton', 'batons']],
  ['dose', 'doses', []],
  ['lamelle', 'lamelles', []],
  ['trait', 'traits', []],
  ['pointe', 'pointes', []],
  ['noix', 'noix', []],
  ['noisette', 'noisettes', []],
  ['bouteille', 'bouteilles', []],
  ['brique', 'briques', []],
  ['canette', 'canettes', []],
  ['louche', 'louches', []],
  ['can', 'cans', []],
]

for (const [sing, plur, other] of WORD_UNITS) {
  DEFS.push({ canon: sing, plural: plur, kind: 'other', short: false, aliases: [plur, sing, ...other] })
}

const BY_CANON = new Map(DEFS.map((d) => [d.canon, d]))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const ALIASES = DEFS.flatMap((d) => d.aliases.map((a) => ({ alias: a, def: d }))).sort(
  (a, b) => b.alias.length - a.alias.length,
)

const UNIT_RE = new RegExp(
  `^(${ALIASES.map((a) => escape(a.alias)).join('|')})(?=$|[\\s,;:()]|d['’])`,
  'i',
)
const ALIAS_MAP = new Map(ALIASES.map((a) => [a.alias.toLowerCase(), a.def]))

/**
 * Unités sans ambiguïté, même sans « de » : « 1 pinch poivre » (Claude), « 1 pincée sel »,
 * « 2 gousses ail » (recettes notées à la main).
 */
const NO_DE_UNITS = new Set([
  'pinch', 'pinches', 'clove', 'cloves', 'slice', 'slices',
  'pincée', 'pincées', 'gousse', 'gousses', 'sachet', 'sachets', 'tranche', 'tranches',
])

/** Reconnaît une unité en tête de texte. Les unités en toutes lettres exigent « de » derrière. */
export function matchUnit(s: string): { unit: string; rest: string } | null {
  const m = s.match(UNIT_RE)
  if (!m) return null
  const def = ALIAS_MAP.get(m[1].toLowerCase())
  if (!def) return null
  const rest = s.slice(m[0].length)
  const bare = NO_DE_UNITS.has(m[1].toLowerCase()) && /^\s+\p{L}/u.test(rest)
  if (!def.short && !bare && !/^\s*(\([^)]*\)\s*)?(de\s|d['’]|des\s|du\s|of\s)/i.test(rest)) return null
  // « 1 l » mais pas « 1 lardon » : la limite de mot est assurée par l'expression.
  return { unit: def.canon, rest }
}

export function unitKind(unit?: string): Kind | undefined {
  if (!unit) return undefined
  return BY_CANON.get(unit)?.kind ?? 'other'
}

export function unitLabel(unit: string, qty?: number): string {
  const def = BY_CANON.get(unit)
  if (def?.plural && qty !== undefined && qty >= 2) return def.plural
  return unit
}

export function isShortUnit(unit: string): boolean {
  return BY_CANON.get(unit)?.short ?? false
}

// --- Nombres -------------------------------------------------------------

const GLYPHS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅕': 0.2 }
const WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, quinze: 15, vingt: 20, one: 1, two: 2, three: 3, four: 4, five: 5,
}

const GLYPH_CLASS = '[½¼¾⅓⅔⅛⅕]'

/** Lit un nombre en tête : « 1,5 », « 1/2 », « 1 ½ », « ½ », « deux », « une demi ». */
export function readNumber(s: string): { value: number; rest: string } | null {
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)(?!\d)/)
  if (m) return { value: +m[1] + +m[2] / +m[3], rest: s.slice(m[0].length) }
  m = s.match(/^(\d+)\s*\/\s*(\d+)(?!\d)/)
  if (m && +m[2] !== 0) return { value: +m[1] / +m[2], rest: s.slice(m[0].length) }
  m = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${GLYPH_CLASS})?`))
  if (m) {
    const v = parseFloat(m[1].replace(',', '.')) + (m[2] ? GLYPHS[m[2]] : 0)
    return { value: v, rest: s.slice(m[0].length) }
  }
  m = s.match(new RegExp(`^(${GLYPH_CLASS})`))
  if (m) return { value: GLYPHS[m[1]], rest: s.slice(m[0].length) }
  m = s.match(/^(une?\s+)?demi(e)?(?:[\s-]+|$)/i)
  if (m) return { value: 0.5, rest: s.slice(m[0].length) }
  m = s.match(/^([a-zéèû]+)\b/i)
  if (m) {
    const w = m[1].toLowerCase()
    if (w in WORDS) {
      let rest = s.slice(m[0].length)
      let value = WORDS[w]
      const half = rest.match(/^\s+et\s+demie?\b/i)
      if (half) {
        value += 0.5
        rest = rest.slice(half[0].length)
      }
      return { value, rest }
    }
  }
  return null
}

/** Affichage français d'une quantité : ½, 1 ¼, 2,5. Les unités métriques restent en décimales. */
export function formatNumber(v: number, decimal = false): string {
  if (decimal) return String(Math.round(v * 100) / 100).replace('.', ',')
  const whole = Math.floor(v + 1e-9)
  const frac = v - whole
  const glyph = [
    [0.25, '¼'],
    [0.5, '½'],
    [0.75, '¾'],
    [1 / 3, '⅓'],
    [2 / 3, '⅔'],
  ].find(([f]) => Math.abs(frac - (f as number)) < 0.01)?.[1] as string | undefined
  if (frac < 0.01) return String(whole)
  if (glyph) return whole ? `${whole} ${glyph}` : glyph
  return String(Math.round(v * 100) / 100).replace('.', ',')
}

function round(v: number, step: number): number {
  return Math.round(v / step) * step
}

/** Arrondi lisible après mise à l'échelle. */
export function niceRound(v: number, unit?: string): number {
  const kind = unitKind(unit)
  if (unit === 'kg' || unit === 'l') return round(v, 0.1)
  if (kind === 'mass' || kind === 'volume') {
    if (v >= 100) return round(v, 5)
    if (v >= 10) return round(v, 1)
    return Math.max(0.5, round(v, 0.5))
  }
  if (v >= 10) return Math.round(v)
  const quarter = round(v, 0.25)
  const third = round(v, 1 / 3)
  const best = Math.abs(v - third) + 0.02 < Math.abs(v - quarter) ? third : quarter
  return best > 0 ? best : 0.25
}

/** Passe en kg, en l ou en cl quand la valeur le demande. */
export function normalizeUnit(value: number, unit?: string): { value: number; unit?: string } {
  if (unit === 'g' && value >= 1000) return { value: value / 1000, unit: 'kg' }
  if (unit === 'kg' && value < 1) return { value: value * 1000, unit: 'g' }
  if (unit === 'ml' && value >= 1000) return { value: value / 1000, unit: 'l' }
  if (unit === 'cl' && value >= 100) return { value: value / 100, unit: 'l' }
  if (unit === 'l' && value < 1) return { value: value * 100, unit: 'cl' }
  return { value, unit }
}

export interface Amount {
  qty?: number
  qtyMax?: number
  unit?: string
}

export function scaleAmount(a: Amount, factor: number): Amount {
  if (a.qty === undefined || factor === 1) return a
  const n = normalizeUnit(a.qty * factor, a.unit)
  const out: Amount = { qty: niceRound(n.value, n.unit), unit: n.unit }
  if (a.qtyMax !== undefined) {
    const k = n.unit === a.unit ? 1 : n.value / (a.qty * factor)
    out.qtyMax = niceRound(a.qtyMax * factor * k, n.unit)
  }
  return out
}

/** « 200 g », « 2 gousses », « 1 ½ », « 2 à 3 c. à s. ». */
export function formatAmount(a: Amount & { qtyText?: string }): string {
  if (a.qty === undefined) {
    if (!a.qtyText) return a.unit ?? ''
    return a.unit ? `${a.qtyText} ${unitLabel(a.unit, 2)}` : a.qtyText
  }
  const k = unitKind(a.unit)
  const dec = k === 'mass' || k === 'volume'
  const q =
    a.qtyMax !== undefined
      ? `${formatNumber(a.qty, dec)} à ${formatNumber(a.qtyMax, dec)}`
      : formatNumber(a.qty, dec)
  const top = a.qtyMax ?? a.qty
  return a.unit ? `${q} ${unitLabel(a.unit, top)}` : q
}

/** Ingrédient mis à l'échelle, découpé pour l'affichage : quantité, puis le reste. */
export function formatIngredientParts(
  ing: { qty?: number; qtyMax?: number; qtyText?: string; unit?: string; name: string },
  factor = 1,
): { amount: string; rest: string } {
  const scaled = { ...scaleAmount(ing, factor), qtyText: ing.qtyText }
  const amount = formatAmount(scaled)
  if (!amount) return { amount: '', rest: ing.name }
  if (ing.unit) return { amount, rest: withDe(ing.name) }
  let name = ing.name
  if (ing.qty !== undefined && scaled.qty !== undefined) {
    const wasPlural = (ing.qtyMax ?? ing.qty) >= 2
    const isPlural = (scaled.qtyMax ?? scaled.qty) >= 2
    if (wasPlural !== isPlural) name = inflect(name, isPlural)
  }
  return { amount, rest: name }
}

// --- Additions pour la liste de courses --------------------------------

/** Additionne deux quantités si leurs unités sont compatibles, sinon null. */
export function addAmounts(a: Amount, b: Amount): Amount | null {
  if (a.qty === undefined && b.qty === undefined) return a.unit === b.unit ? { unit: a.unit } : null
  if (a.qty === undefined) return a.unit === undefined || a.unit === b.unit ? b : null
  if (b.qty === undefined) return b.unit === undefined || a.unit === b.unit ? a : null
  if (a.unit === b.unit) return { qty: a.qty + b.qty, unit: a.unit }
  const ka = a.unit && BY_CANON.get(a.unit)
  const kb = b.unit && BY_CANON.get(b.unit)
  if (ka && kb && ka.factor && kb.factor && ka.kind === kb.kind) {
    const base = a.qty * ka.factor + b.qty * kb.factor
    if (ka.kind === 'mass') {
      return base >= 1000 ? { qty: round(base / 1000, 0.01), unit: 'kg' } : { qty: round(base, 1), unit: 'g' }
    }
    if (base >= 1000) return { qty: round(base / 1000, 0.01), unit: 'l' }
    if (a.unit === 'cl' || b.unit === 'cl') return { qty: round(base / 10, 0.5), unit: 'cl' }
    return { qty: round(base, 1), unit: 'ml' }
  }
  return null
}
