// Orari dei negozi (formato Kassalapp: { monday: "07:00-23:00", sunday: null }) in ora di Oslo,
// con le feste norvegesi (giorni rossi), quando i supermercati sono chiusi come di domenica.

export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
export type Weekday = (typeof WEEKDAYS)[number]
export type OpeningHours = Partial<Record<Weekday, string | null>>

const TZ = 'Europe/Oslo'

/** Data e ora locali di Oslo per un istante. */
export interface OsloTime {
  day: string // YYYY-MM-DD
  minutes: number // minuti dalla mezzanotte
}

export function osloTime(d: Date): OsloTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { day: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const weekdayOf = (day: string): Weekday => WEEKDAYS[new Date(day + 'T00:00:00Z').getUTCDay()]

/** Pasqua (calendario gregoriano, algoritmo di Meeus). */
export function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const dayN = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${String(month).padStart(2, '0')}-${String(dayN).padStart(2, '0')}`
}

/** Giorni rossi norvegesi (helligdager): nome della festa o null. */
export function norwegianHoliday(day: string): string | null {
  const year = Number(day.slice(0, 4))
  const e = easter(year)
  const fixed: Record<string, string> = {
    '01-01': 'Capodanno', '05-01': 'Festa dei lavoratori', '05-17': 'Festa nazionale (17 mai)',
    '12-25': 'Natale', '12-26': 'Santo Stefano',
  }
  const moving: [number, string][] = [
    [-3, 'Giovedì santo'], [-2, 'Venerdì santo'], [0, 'Pasqua'], [1, 'Pasquetta'],
    [39, 'Ascensione'], [49, 'Pentecoste'], [50, 'Lunedì di Pentecoste'],
  ]
  if (fixed[day.slice(5)]) return fixed[day.slice(5)]
  for (const [offset, name] of moving) if (addDays(e, offset) === day) return name
  return null
}

/** Giorno "di chiusura": domenica o festa. */
export function isClosedDay(day: string): boolean {
  return weekdayOf(day) === 'sunday' || norwegianHoliday(day) !== null
}

/** "07:00-23:00" → [420, 1380]. Accetta anche "7-23", "07.00 – 23.00". null se chiuso o illeggibile. */
export function parseSpan(s: string | null | undefined): [number, number] | null {
  if (!s) return null
  const m = s.match(/(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?/)
  if (!m) return null
  const open = Number(m[1]) * 60 + Number(m[2] ?? 0)
  let close = Number(m[3]) * 60 + Number(m[4] ?? 0)
  if (close === 0) close = 24 * 60
  return close > open ? [open, close] : null
}

/** Orario di un giorno preciso: nelle feste valgono gli orari della domenica. */
export function spanOn(hours: OpeningHours, day: string): [number, number] | null {
  const wd = norwegianHoliday(day) ? 'sunday' : weekdayOf(day)
  return parseSpan(hours[wd])
}

export function isOpenAt(hours: OpeningHours, t: OsloTime): boolean {
  const span = spanOn(hours, t.day)
  return span !== null && t.minutes >= span[0] && t.minutes < span[1]
}

export interface Opening {
  day: string
  opensAt: number
  closesAt: number
}

/** Prossima apertura da adesso (se è aperto ora, l'apertura in corso). Cerca fino a 8 giorni. */
export function nextOpening(hours: OpeningHours, t: OsloTime): Opening | null {
  for (let i = 0; i < 8; i++) {
    const day = addDays(t.day, i)
    const span = spanOn(hours, day)
    if (!span) continue
    if (i === 0 && t.minutes >= span[1]) continue
    return { day, opensAt: span[0], closesAt: span[1] }
  }
  return null
}

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** "oggi alle 07:00", "domani alle 07:00", "lunedì alle 07:00". */
export function describeOpening(o: Opening, today: string): string {
  const when = o.day === today ? 'oggi' : o.day === addDays(today, 1) ? 'domani'
    : new Date(o.day + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', timeZone: 'UTC' })
  return `${when} alle ${hhmm(o.opensAt)}`
}
