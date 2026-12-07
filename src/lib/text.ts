export const uid = (): string => crypto.randomUUID()

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}️‍⃣]/gu

export function stripEmojis(s: string): string {
  return s.replace(EMOJI, '').replace(/\s{2,}/g, ' ')
}

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export function capitalize(s: string): string {
  return s ? s[0].toLocaleUpperCase('fr') + s.slice(1) : s
}

const STOP = new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'en', 'et', 'pour', 'of', 'the'])

/** Mots significatifs d'un nom de produit, sans accents, au singulier approximatif. */
export function keyWords(name: string): string[] {
  return stripAccents(name.toLowerCase())
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/['’`\-_/]/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 2 ? w.replace(/[sx]$/, '') : w))
}

/** Clé de comparaison d'un produit : « Pommes de terre » et « pomme de terre » donnent la même. */
export function productKey(name: string): string {
  return keyWords(name).join(' ')
}

/**
 * Un des produits nommés se retrouve-t-il dans ce nom ? Un produit compte aussi dans
 * un nom plus long : « sel » dans « gros sel », « poivre » dans « poivre du moulin ».
 */
export function productMatcher(names: string[]): (name: string) => boolean {
  const keys = names.map(productKey).filter(Boolean)
  return (name) => {
    const k = ` ${productKey(name)} `
    return keys.some((p) => k.includes(` ${p} `))
  }
}

/** « de farine », « d'huile ». */
export function withDe(name: string): string {
  const n = name.trim()
  const lower = stripAccents(n.toLowerCase())
  const elide = /^[aeiouyœ]/.test(lower) || /^h(uile|erbe|ysope|ari(?!cot))/.test(lower)
  return elide ? `d'${n}` : `de ${n}`
}

const LINKERS = new Set(['de', 'du', 'des', 'à', 'a', 'au', 'aux', 'en', 'pour', 'la', 'le', 'les', 'et', 'avec', 'sans'])

function pluralWord(w: string): string {
  if (/[sxz]$/i.test(w)) return w
  if (/(eau|au|eu)$/i.test(w)) return `${w}x`
  return `${w}s`
}

function singularWord(w: string): string {
  if (w.length <= 3) return w
  if (/eaux$/i.test(w)) return w.slice(0, -1)
  if (/s$/i.test(w) && !/(ss|is|us|as)$/i.test(w)) return w.slice(0, -1)
  return w
}

/**
 * Accorde les premiers mots d'un nom (« oignon rouge » ↔ « oignons rouges »),
 * jusqu'au premier mot de liaison (« pomme de terre » → « pommes de terre »).
 */
export function inflect(name: string, plural: boolean): string {
  const words = name.split(' ')
  let done = false
  return words
    .map((w) => {
      if (done) return w
      if (LINKERS.has(w.toLowerCase()) || /['’]/.test(w) || !/^[\p{L}-]+$/u.test(w)) {
        done = true
        return w
      }
      return plural ? pluralWord(w) : singularWord(w)
    })
    .join(' ')
}

/** Durée lisible : 90 → « 1 h 30 ». */
export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

/** « 1 h 30 », « 1h30 », « 45 min », « 2 heures » → minutes. */
export function parseDuration(s: string): number | undefined {
  const t = stripAccents(s.toLowerCase())
  const hm = t.match(/(\d+(?:[.,]\d+)?)\s*(?:h|heures?|hours?|hrs?)(?![a-z])\.?\s*(?:(\d{1,2})\s*(?:min(?:utes?)?|mn)?)?/)
  if (hm) {
    const h = parseFloat(hm[1].replace(',', '.'))
    return Math.round(h * 60 + (hm[2] ? parseInt(hm[2], 10) : 0))
  }
  const m = t.match(/(\d+)\s*(?:min(?:utes?)?|mn)(?![a-z])/)
  if (m) return parseInt(m[1], 10)
  return undefined
}

/** Repère les durées dans un texte d'étape, pour en faire des minuteurs. */
export function findDurations(text: string): { start: number; end: number; minutes: number }[] {
  const out: { start: number; end: number; minutes: number }[] = []
  const re =
    /(\d+(?:[.,]\d+)?)(?:\s*(?:à|-|–)\s*(\d+(?:[.,]\d+)?))?\s*(h|heures?|hours?|min(?:utes?)?|mn)(?![a-zà-ÿ])(?:\s*(\d{1,2})\b(?!\s*(?:°|%|g\b|cm)))?/gi
  for (const m of text.matchAll(re)) {
    const unit = m[3].toLowerCase()
    const hi = parseFloat((m[2] ?? m[1]).replace(',', '.'))
    const isHour = unit.startsWith('h')
    let minutes = isHour ? hi * 60 : hi
    if (isHour && m[4]) minutes += parseInt(m[4], 10)
    if (minutes > 0 && minutes <= 48 * 60) {
      out.push({ start: m.index!, end: m.index! + m[0].length, minutes: Math.round(minutes) })
    }
  }
  return out
}
