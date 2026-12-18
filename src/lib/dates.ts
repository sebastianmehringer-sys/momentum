/** Datumsangaben sind einfache Texte im Format JJJJ-MM-TT (ohne Uhrzeit, ohne Zeitzone). */

import { daysBetween } from '../../supabase/functions/_shared/core.ts'

// Die Rechenfunktionen teilen sich App und Server
export { addDays, daysBetween, weekStart } from '../../supabase/functions/_shared/core.ts'

export function toDateString(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function today(): string {
  return toDateString(new Date())
}

/** 2026-11-14 -> 14.11.2026 */
export function formatDate(s: string): string {
  const [y, m, d] = s.split('-')
  return `${d}.${m}.${y}`
}

/** 2026-11-14 -> 14.11. */
export function formatDayMonth(s: string): string {
  const [, m, d] = s.split('-')
  return `${d}.${m}.`
}

/** Kalenderabstand zwischen zwei Daten (from ≤ to) in Jahren, Monaten und Tagen */
export function calendarDiff(from: string, to: string): { years: number; months: number; days: number } {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  let months = (ty - fy) * 12 + (tm - fm)
  if (td < fd) months--
  // Gleicher Tag n Monate später; gibt es den Tag nicht (z. B. 31.), zählt der Monatsletzte
  const anchor = (n: number) => {
    const y = fy + Math.floor((fm - 1 + n) / 12)
    const m = ((fm - 1 + n) % 12) + 1
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(fd, lastDay)).padStart(2, '0')}`
  }
  if (months > 0 && anchor(months) > to) months--
  return { years: Math.floor(months / 12), months: months % 12, days: daysBetween(anchor(months), to) }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Dauer lesbar: ab 1 Jahr „1 Jahr, 7 Monate“, ab 1 Monat „3 Monate, 12 Tage“, sonst „12 Tage“.
 * Teile mit 0 fallen weg. dative = Form nach „vor“ („vor 2 Jahren, 3 Monaten“).
 */
export function formatDuration(from: string, to: string, dative = false): string {
  const { years, months, days } = calendarDiff(from, to)
  const y = plural(years, 'Jahr', dative ? 'Jahren' : 'Jahre')
  const m = plural(months, 'Monat', dative ? 'Monaten' : 'Monate')
  const d = plural(days, 'Tag', dative ? 'Tagen' : 'Tage')
  if (years > 0) return months > 0 ? `${y}, ${m}` : y
  if (months > 0) return days > 0 ? `${m}, ${d}` : m
  return d
}

/** „noch 12 Tage“, „noch 1 Jahr, 7 Monate“, „morgen“, „heute“, „vor 3 Tagen“ */
export function countdownLabel(due: string, now = today()): string {
  const days = daysBetween(now, due)
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days > 1) return `noch ${formatDuration(now, due)}`
  if (days === -1) return 'gestern'
  return `vor ${formatDuration(due, now, true)}`
}
