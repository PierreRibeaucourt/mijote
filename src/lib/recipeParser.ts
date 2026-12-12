import type { IngredientGroup, Recipe, Step } from './types'
import { cleanInline, parseIngredient } from './ingredient'
import { parseDuration, stripAccents, stripEmojis, uid } from './text'

export interface ParsedRecipe {
  title: string
  description?: string
  servings?: number
  prepMinutes?: number
  cookMinutes?: number
  restMinutes?: number
  ingredientGroups: IngredientGroup[]
  steps: Step[]
  tips: string[]
  source?: string
}

type Section = 'head' | 'ingredients' | 'steps' | 'tips'

interface Line {
  text: string
  /** 1 à 6 : titre markdown ; 7 : ligne entièrement en gras. */
  heading: number
  bullet: boolean
  number?: number
  blankBefore: boolean
  boldLead?: { title: string; rest: string }
  endsWithColon: boolean
}

const norm = (s: string) => stripAccents(s.normalize('NFKC').toLowerCase()).replace(/[’]/g, "'").trim()

/** Texte d'un intertitre sans décoration autour : « ■ ÉTAPES », « — NOTES — », « ÉTAPES : ». */
const headKey = (s: string) =>
  norm(s)
    .replace(/^[^\p{L}\p{N}(]+/u, '')
    .replace(/[^\p{L}\p{N})]+$/u, '')

// --- Lignes ---------------------------------------------------------------

function tableToLines(rows: string[][]): string[] {
  if (rows.length === 0) return []
  if (rows.length === 1) return [rows[0].join(' · ')]
  const [head, ...body] = rows
  const h = head.map(norm)
  const qi = h.findIndex((c) => /quantit|qte|amount/.test(c))
  const ni = h.findIndex((c) => /ingr|produit|aliment|ingredient/.test(c))
  if (qi >= 0 && ni >= 0) return body.map((r) => `${r[qi] ?? ''} ${r[ni] ?? ''}`.trim())
  return body.map((r) => r.map((c, i) => `${head[i] ?? ''} ${c}`.trim()).join(' · '))
}

function toLines(input: string): Line[] {
  const out: Line[] = []
  let blank = true
  let table: string[][] = []

  const push = (rawContent: string, heading = 0) => {
    let content = rawContent.trim()
    let bullet = false
    let number: number | undefined
    const b = content.match(/^[-*•–·+]\s+(.*)$/)
    if (b && !/^\*\*/.test(content)) {
      bullet = true
      content = b[1]
    }
    const n = content.match(/^(?:\*\*)?(\d{1,2})\s*[.)]\s+(.*)$/)
    if (n) {
      number = +n[1]
      content = (content.startsWith('**') ? '**' : '') + n[2]
    }
    const boldOnly = /^\*\*[^*]+\*\*\s*:?\s*$/.test(content) || /^__[^_]+__\s*:?\s*$/.test(content)
    const lead = content.match(/^\*\*(.+?)\*\*\s*[:.\-–—]?\s*(.+)$/)
    const text = cleanInline(content)
    if (!text) return
    out.push({
      text,
      heading: heading || (boldOnly && !bullet && number === undefined ? 7 : 0),
      bullet,
      number,
      blankBefore: blank,
      boldLead: lead && !boldOnly ? { title: cleanInline(lead[1]).replace(/[:.]$/, ''), rest: cleanInline(lead[2]) } : undefined,
      endsWithColon: /:\s*$/.test(text),
    })
    blank = false
  }

  const flushTable = () => {
    for (const l of tableToLines(table)) push(l)
    table = []
  }

  for (const rawLine of input.replace(/\r\n?/g, '\n').split('\n')) {
    // Les pages web glissent des caractères invisibles (espaces de largeur nulle, césures).
    let line = stripEmojis(rawLine.replace(/\s*⏱\S*\s*[\dhmins\s]*$/u, '')).replace(/\p{Cf}/gu, '').replace(/\t/g, '  ').replace(/ /g, ' ').trimEnd()
    if (/^\s*\|/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => cleanInline(c))
      if (!cells.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) table.push(cells)
      continue
    }
    if (table.length) flushTable()
    if (/^\s*```/.test(line) || /^\s*([-*_])\1{2,}\s*$/.test(line) || !line.trim()) {
      blank = true
      continue
    }
    line = line.replace(/^\s*>\s?/, '')
    const h = line.match(/^\s*(#{1,6})\s+(.*)$/)
    if (h) push(h[2], h[1].length)
    else push(line)
  }
  if (table.length) flushTable()
  return out
}

// --- Classement --------------------------------------------------------------

/** « Étape 2 », « Étape 2 : Cuire » : une étape, pas l'intertitre des étapes. */
const INLINE_TIP = /^(?:notes?|astuces?|conseils?|remarques?|variantes?|(?:bon )?à savoir)\s*:\s*(\S.*)$/iu
const STEP_HEAD = /^(etape|step)\s*\d{1,2}\b/

/** Mots qui annoncent une partie, même précédés d'un ou deux mots : « Mes notes », « Étapes de cuisson ». */
const LOOSE: [Section, string][] = [
  ['ingredients', 'ingredients?'],
  ['steps', 'etapes?|instructions?|realisation|deroulement'],
  ['tips', 'notes?|astuces?|conseils?|remarques?|variantes?|bon a savoir|a savoir|le petit plus|pour aller plus loin'],
]

/**
 * Partie annoncée par une ligne courte, en dehors des intertitres exacts : « NOTES DU CHEF »,
 * « 1. ÉTAPES », « Quelques notes ». Une ligne qui commence par « Pour » reste un groupe d'ingrédients.
 */
function looseClass(text: string, maxWords: number): Section | null {
  const t = headKey(text)
    .replace(/^\d{1,2}\s*[.)\-–—]\s*/, '')
    .replace(/[:.!\s]+$/, '')
  if (!t || t.split(/\s+/).length > maxWords || /^pour\b/.test(t) || STEP_HEAD.test(t)) return null
  for (const [cls, words] of LOOSE) if (new RegExp(String.raw`^(\S+\s+){0,2}(${words})\b`).test(t)) return cls
  return null
}

function classify(text: string): Section | null {
  const t = headKey(text)
  if (/^(preparation|cuisson|repos)\s*:\s*\d/.test(t)) return null
  if (STEP_HEAD.test(t)) return 'steps'
  if (/^(les\s+)?ingredients?\b|^liste des ingredients|^ce qu'il (vous|te) faut|^il (vous|te) faut/.test(t)) {
    return 'ingredients'
  }
  if (
    t.length <= 45 &&
    /^(la\s+|les\s+)?(preparation|etapes?|instructions?|methode|deroule|directions?|steps?|method|realisation|marche a suivre|progression|recette|deroulement|mode operatoire)\b/.test(
      t,
    )
  ) {
    return 'steps'
  }
  if (
    /^(astuces?|conseils?|tips?|notes?|variantes?|variations?|remarques?|suggestions?|pour aller plus loin|le petit plus|bon a savoir|accompagnements?|pour servir|service|conservation|serving|storage|a savoir|mes conseils|nos conseils|idees?|presentation|degustation)\b/.test(
      t,
    )
  ) {
    return 'tips'
  }
  return null
}

/**
 * Intertitre écrit seul sur sa ligne, sans # ni deux-points, comme dans un texte copié
 * depuis une réponse affichée ou une page : « Ingrédients », « ÉTAPES », « Ingrédients (pour 4 personnes) »,
 * « Étapes de préparation ». La liste est stricte : une phrase qui commence par l'un de ces mots reste du texte.
 */
const PLAIN_HEADING =
  /^(les\s+)?(ingredients?|preparation|etapes?|instructions?|methode|realisation|deroulement|marche a suivre|astuces?|conseils?|notes?|variantes?|remarques?|suggestions?|conservation|accompagnements?|pour servir|steps?|method|directions|tips)(\s*\(.*\)|\s+pour\s.*|\s+(de\s+la|de|du|des)\s+(recette|preparation|realisation))?$/

/** « 6 personnes », « Pour 4 personnes » seul sur sa ligne, sous l'intertitre des ingrédients. */
const SERVINGS_LINE = /^(pour\s+)?\d+(\s*a\s*\d+)?\s*(personnes?|pers\.?|portions?|parts?|convives)$/


const isPlainHeading = (text: string) => PLAIN_HEADING.test(headKey(text))

const CHATTER_START =
  /^(voici|here('|’)?s|here is|bien s[uû]r|avec plaisir|d'accord|ok\b|parfait|super|excellente?|tr[eè]s bonne id[ée]e|je te propose|je vous propose)/i
const CHATTER_END =
  /^(bon app[ée]tit|n'h[ée]site|dis-moi|veux-tu|souhaites-tu|tu veux|si tu veux|voulez-vous|let me know|enjoy|r[ée]gale-toi|r[ée]galez-vous)/i

const isChatter = (t: string) => CHATTER_START.test(t)
const isClosing = (t: string) => CHATTER_END.test(t) || /\?\s*$/.test(t)

interface Meta {
  servings?: number
  prepMinutes?: number
  cookMinutes?: number
  restMinutes?: number
}

/** Lit « Pour 4 personnes · Préparation : 15 min · Cuisson : 30 min ». */
function readMeta(text: string, meta: Meta): boolean {
  const s = norm(text)
  let hit = false
  const sv =
    s.match(/pour\s+(\d+)\s*(?:a\s*\d+\s*)?(?:personnes?|pers\b|portions?|parts?|convives?|gourmands?|adultes?|enfants?)/) ??
    s.match(/(\d+)\s*(?:a\s*\d+\s*)?(?:personnes|portions|parts|servings|people|pers\b)/) ??
    s.match(/(?:portions?|parts?|personnes|servings|rendement|yield|convives)\s*:?\s*(\d+)/) ??
    s.match(/serves\s*(\d+)/)
  if (sv) {
    meta.servings ??= +sv[1]
    hit = true
  }
  const time = (re: RegExp, key: keyof Meta) => {
    const m = s.match(re)
    if (!m) return
    const d = parseDuration(m[1])
    if (d !== undefined) {
      if (meta[key] === undefined) meta[key] = d
      hit = true
    }
  }
  time(/(?:preparation|prep(?:aration)?\s*time|prep)\s*:?\s*([^·|,;•]+)/, 'prepMinutes')
  time(/(?:cuisson|cook(?:ing)?\s*time|cook)\s*:?\s*([^·|,;•]+)/, 'cookMinutes')
  time(/(?:repos|refrigeration|marinade|attente|rest(?:ing)?(?:\s*time)?)\s*:?\s*([^·|,;•]+)/, 'restMinutes')
  if (/(temps total|total)\s*:?\s*\d|(difficulte|niveau|cout|budget)\s*:/.test(s)) hit = true
  return hit && s.length < 160
}

function cleanTitle(t: string): string {
  return t
    .replace(/^recette\s*:\s*/i, '')
    .replace(/[:\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Numéro d'étape dans un intertitre : « 1. Préparer la pâte », « Étape 2 : Cuire ». */
function stepTitle(text: string): string | null {
  const m = text.match(/^(?:(?:[ée]tape|step)\s*)?\d{1,2}\s*[.):\-–—]?\s*(.*)$/i)
  if (m && (/^(?:[ée]tape|step)/i.test(text) || /^\d{1,2}\s*[.):\-–—]/.test(text))) return m[1].trim()
  return null
}

// --- Lecture du texte -------------------------------------------------------

function parseText(input: string, partial = false): ParsedRecipe | null {
  const lines = toLines(input)
  if (!lines.length && !partial) return null
  const hasMdHeading = lines.some((l) => l.heading >= 1 && l.heading <= 6)

  let section: Section = 'head'
  let title: string | undefined
  const desc: string[] = []
  const meta: Meta = {}
  const groups: IngredientGroup[] = []
  let group: IngredientGroup | null = null
  const steps: Step[] = []
  let step: Step | null = null
  let pendingSection: string | undefined
  const tips: string[] = []
  let sawSections = false

  const newGroup = (name?: string) => {
    group = { id: uid(), name, items: [] }
    groups.push(group)
    return group
  }
  const newStep = (fields: Partial<Step>) => {
    step = { id: uid(), text: '', ...fields }
    if (pendingSection) {
      step.section = pendingSection
      pendingSection = undefined
    }
    steps.push(step)
    return step
  }
  const addIngredient = (text: string) => {
    const g = group ?? newGroup()
    g.items.push({ id: uid(), ...parseIngredient(text) })
  }

  // Étapes numérotées ou à puces : une ligne sans numéro prolonge l'étape en cours.
  let listedSteps = false
  for (const line of lines) {
    const { text } = line
    const plain = !line.bullet && line.number === undefined
    // Le titre de la recette d'abord : « Mes notes de cuisine » peut en être un.
    const looseOk: boolean = section !== 'head' || !!title
    // « ÉTAPES DE CUISSON », « - ÉTAPES », « 2. NOTES » : une ligne courte qui ouvre la partie suivante.
    const opens =
      looseOk && !/[.,;]$/.test(text) && !/:\s*\S/.test(text) && (looseClass(text, 5) ?? section) !== section
    const headingLike =
      line.heading > 0 || opens || (plain && ((line.endsWithColon && text.length < 60) || isPlainHeading(text)))

    // « Note : … » ou « **Astuce :** … » après les ingrédients ou les étapes : une astuce, pas une étape.
    const inlineTip = section !== 'head' && plain ? INLINE_TIP.exec(text) : null
    if (inlineTip) {
      tips.push(inlineTip[1])
      continue
    }

    // « Étape 2 » seul sur sa ligne, comme sur les sites de recettes : le texte suit en dessous.
    if (plain && title && /^(etape|step)\s*\d{1,2}\s*[:.]?$/.test(norm(text))) {
      section = 'steps'
      sawSections = true
      group = null
      newStep({})
      continue
    }

    if (headingLike) {
      const cls: Section | null = classify(text) ?? (looseOk ? looseClass(text, 10) : null)
      // « ### Étape 1 : Préparer la pâte » ouvre une étape, avec son titre.
      const stepHead = cls === 'steps' && STEP_HEAD.test(norm(text))
      if (stepHead && section !== 'steps') {
        section = 'steps'
        sawSections = true
        group = null
      }
      if (cls && !stepHead) {
        if (cls === 'ingredients') readMeta(text, meta)
        if (cls === 'steps') readMeta(text, meta)
        section = cls
        sawSections = true
        group = null
        step = null
        continue
      }
      if (section === 'head') {
        if (readMeta(text, meta)) continue
        const titleAllowed = line.heading >= 1 && line.heading <= 6 ? true : !hasMdHeading
        if (!title && titleAllowed && !isChatter(text) && !line.endsWithColon) {
          title = cleanTitle(text)
        }
        continue
      }
      if (section === 'ingredients') {
        newGroup(text.replace(/:\s*$/, ''))
        continue
      }
      if (section === 'steps') {
        const st = line.number !== undefined ? text : stepTitle(text)
        if (st !== null) newStep({ title: st.replace(/:\s*$/, '') || undefined })
        else {
          pendingSection = text.replace(/:\s*$/, '')
          step = null
        }
        continue
      }
      if (section === 'tips') {
        if (!isClosing(text)) tips.push(text.replace(/:\s*$/, ''))
        continue
      }
    }

    if (section === 'head') {
      if (readMeta(text, meta)) continue
      if (!title) {
        if (hasMdHeading || isChatter(text) || line.endsWithColon) continue
        title = cleanTitle(text)
        continue
      }
      if (line.bullet && !sawSections) {
        section = 'ingredients'
        addIngredient(text)
        continue
      }
      if (line.number !== undefined && !sawSections) {
        section = 'steps'
        listedSteps = true
        newStep(line.boldLead ? { title: line.boldLead.title, text: line.boldLead.rest } : { text })
        continue
      }
      if (!isChatter(text)) desc.push(text)
      continue
    }

    if (section === 'ingredients') {
      // Une liste numérotée après les ingrédients, sans intertitre : ce sont les étapes.
      if (line.number !== undefined && !line.bullet && group && (group as IngredientGroup).items.length > 2) {
        section = 'steps'
      } else {
        if (isClosing(text)) continue
        if (plain && SERVINGS_LINE.test(norm(text))) {
          readMeta(text, meta)
          continue
        }
        addIngredient(text)
        continue
      }
    }

    if (section === 'steps') {
      if (isClosing(text)) continue
      if (line.number !== undefined || line.bullet) {
        listedSteps = true
        newStep(line.boldLead ? { title: line.boldLead.title, text: line.boldLead.rest } : { text })
        continue
      }
      const cur = step as Step | null
      // Une phrase finie puis une ligne qui commence par une majuscule : une nouvelle étape (texte lu sur une photo).
      const newSentence = !listedSteps && !!cur?.text && /[.!?…]$/.test(cur.text) && /^\p{Lu}/u.test(text)
      if (cur && (!cur.text || !line.blankBefore) && !newSentence) {
        cur.text = cur.text ? `${cur.text} ${text}` : text
      } else {
        newStep(line.boldLead ? { title: line.boldLead.title, text: line.boldLead.rest } : { text })
      }
      continue
    }

    if (section === 'tips') {
      if (isClosing(text)) continue
      tips.push(line.boldLead ? `${line.boldLead.title} : ${line.boldLead.rest}` : text)
    }
  }

  for (const s of steps) {
    if (!s.text && s.title) {
      s.text = s.title
      delete s.title
    }
  }
  const ingredientGroups = groups.filter((g) => g.items.length > 0)
  const cleanSteps = steps.filter((s) => s.text)
  if (!ingredientGroups.length && !cleanSteps.length && !partial) return null

  return {
    title: title || (partial ? '' : 'Nouvelle recette'),
    description: desc.join(' ').trim() || undefined,
    ...meta,
    ingredientGroups,
    steps: cleanSteps,
    tips,
  }
}

// --- JSON (schema.org ou export Mijote) -------------------------------------

function isoMinutes(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined
  const m = v.match(/^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?/i)
  if (!m || (!m[1] && !m[2])) return undefined
  return (+(m[1] ?? 0)) * 60 + +(m[2] ?? 0)
}

function textOf(v: unknown): string {
  if (typeof v === 'string') return v
  if (v && typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text)
  if (v && typeof v === 'object' && 'name' in v) return String((v as { name: unknown }).name)
  return ''
}

function findRecipeObject(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== 'object') return null
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findRecipeObject(x)
      if (r) return r
    }
    return null
  }
  const o = v as Record<string, unknown>
  const type = o['@type']
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return o
  if (Array.isArray(o.ingredientGroups) && Array.isArray(o.steps)) return o
  if (o['@graph']) return findRecipeObject(o['@graph'])
  return null
}

function fromJson(o: Record<string, unknown>): ParsedRecipe | null {
  if (Array.isArray(o.ingredientGroups)) {
    const r = o as unknown as Partial<Recipe>
    return {
      title: String(r.title ?? 'Nouvelle recette'),
      description: r.description,
      servings: r.servings,
      prepMinutes: r.prepMinutes,
      cookMinutes: r.cookMinutes,
      restMinutes: r.restMinutes,
      ingredientGroups: (r.ingredientGroups ?? []).map((g) => ({
        id: uid(),
        name: g.name,
        items: g.items.map((i) => ({ ...i, id: uid() })),
      })),
      steps: (r.steps ?? []).map((s) => ({ ...s, id: uid() })),
      tips: r.tips ?? [],
      source: r.source,
    }
  }
  const yieldRaw = Array.isArray(o.recipeYield) ? o.recipeYield[0] : o.recipeYield
  const servings = parseInt(String(yieldRaw ?? ''), 10)
  const steps: Step[] = []
  const walk = (v: unknown, section?: string) => {
    if (typeof v === 'string') {
      for (const part of v.split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
        steps.push({ id: uid(), text: cleanInline(part), section })
        section = undefined
      }
    } else if (Array.isArray(v)) {
      for (const x of v) walk(x, section)
    } else if (v && typeof v === 'object') {
      const x = v as Record<string, unknown>
      if (x['@type'] === 'HowToSection') walk(x.itemListElement, textOf(x) || undefined)
      else {
        const t = textOf(x)
        if (t) steps.push({ id: uid(), text: cleanInline(t), section })
      }
    }
  }
  walk(o.recipeInstructions)
  const ingredients = Array.isArray(o.recipeIngredient) ? (o.recipeIngredient as unknown[]).map(String) : []
  return {
    title: cleanInline(String(o.name ?? 'Nouvelle recette')),
    description: typeof o.description === 'string' ? cleanInline(o.description) : undefined,
    servings: Number.isFinite(servings) && servings > 0 ? servings : undefined,
    prepMinutes: isoMinutes(o.prepTime),
    cookMinutes: isoMinutes(o.cookTime),
    ingredientGroups: ingredients.length
      ? [{ id: uid(), items: ingredients.map((i) => ({ id: uid(), ...parseIngredient(i) })) }]
      : [],
    steps,
    tips: [],
    source: typeof o.url === 'string' ? o.url : undefined,
  }
}

function tryJson(input: string): ParsedRecipe | null {
  const candidates: string[] = []
  const fence = input.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) candidates.push(fence[1])
  for (const m of input.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) candidates.push(m[1])
  const t = input.trim()
  if (t.startsWith('{') || t.startsWith('[')) candidates.push(t)
  for (const c of candidates) {
    try {
      const obj = findRecipeObject(JSON.parse(c))
      if (obj) {
        const r = fromJson(obj)
        if (r && (r.ingredientGroups.length || r.steps.length)) return r
      }
    } catch {
      // pas du JSON : on passe à la suite
    }
  }
  return null
}

/** Lit une recette collée depuis Claude, ChatGPT, Gemini ou un site (JSON schema.org). */
export function parseRecipe(input: string): ParsedRecipe | null {
  if (!input.trim()) return null
  return tryJson(input) ?? parseText(input)
}

/**
 * Relit le texte de l'éditeur, même incomplet : sans titre, sans ingrédient ni étape.
 * Une recette en cours d'écriture doit toujours pouvoir revenir en fiche.
 */
export function parseDraft(input: string): ParsedRecipe {
  return tryJson(input) ?? parseText(input, true)!
}

/** Le texte n'est qu'un lien : on ne peut pas le lire sans serveur. */
export function isOnlyUrl(input: string): boolean {
  return /^\s*https?:\/\/\S+\s*$/.test(input)
}
