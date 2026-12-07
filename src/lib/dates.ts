/** Dates locales au format AAAA-MM-JJ, sans fuseau horaire. */

export function toISODate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(s: string, n: number): string {
  const d = fromISODate(s)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** Lundi de la semaine qui contient cette date. */
export function weekStartOf(s: string): string {
  const d = fromISODate(s)
  const shift = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - shift)
  return toISODate(d)
}

export const today = (): string => toISODate(new Date())

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

const DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' })
const DAY_SHORT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const MONTH_SHORT = new Intl.DateTimeFormat('fr-FR', { month: 'short' })

export const dayName = (s: string): string => DAY.format(fromISODate(s))
export const dayShort = (s: string): string => DAY_SHORT.format(fromISODate(s)).replace('.', '')
export const dayNumber = (s: string): number => fromISODate(s).getDate()

/** « Semaine du 7 au 13 déc. » */
export function weekLabel(weekStart: string): string {
  const a = fromISODate(weekStart)
  const b = fromISODate(addDays(weekStart, 6))
  const ma = MONTH_SHORT.format(a)
  const mb = MONTH_SHORT.format(b)
  return ma === mb ? `${a.getDate()} au ${b.getDate()} ${mb}` : `${a.getDate()} ${ma} au ${b.getDate()} ${mb}`
}
