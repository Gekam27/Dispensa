// Spese ed entrate fisse: ogni mese, il giorno giusto, diventano un movimento (una volta sola).
import type { NewPayment } from '../../data/source'
import type { RecurringPayment } from '../../data/types'
import type { MonthRange } from './totals'

/** Quanti mesi indietro si recuperano al massimo (se non apri l'app per un po'). */
export const CATCH_UP_MONTHS = 12

const pad = (n: number) => String(n).padStart(2, '0')
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate()

/** Chiave unica del movimento di quel mese: il database non ne accetta due uguali. */
export const occurrenceKey = (r: Pick<RecurringPayment, 'id'>, y: number, m: number) => `fissa:${r.id}:${y}-${pad(m + 1)}`

/** Data del movimento in quel mese (giorno 31 = ultimo giorno), alle 08:00 ora locale. */
export function occurrenceDate(r: Pick<RecurringPayment, 'day_of_month'>, y: number, m: number): Date {
  return new Date(y, m, Math.min(r.day_of_month, daysIn(y, m)), 8, 0, 0)
}

const startOf = (r: Pick<RecurringPayment, 'starts_on'>) => {
  const [y, m] = r.starts_on.split('-').map(Number)
  return new Date(y, (m || 1) - 1, 1)
}

/** I movimenti dovuti fino a oggi (al massimo CATCH_UP_MONTHS mesi indietro), da creare se mancano. */
export function dueOccurrences(list: RecurringPayment[], now = new Date()): (NewPayment & { dedupe_key: string })[] {
  const out: (NewPayment & { dedupe_key: string })[] = []
  const floor = new Date(now.getFullYear(), now.getMonth() - CATCH_UP_MONTHS + 1, 1)
  for (const r of list) {
    if (!r.active) continue
    const s = startOf(r)
    for (let d = new Date(Math.max(s.getTime(), floor.getTime())); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const at = occurrenceDate(r, d.getFullYear(), d.getMonth())
      if (at > now) break
      out.push({
        amount_nok: r.amount_nok, merchant: r.label, paid_at: at.toISOString(), category: r.category, kind: r.kind,
        status: 'ok', source: 'recurring', dedupe_key: occurrenceKey(r, d.getFullYear(), d.getMonth()),
      })
    }
  }
  return out
}

/** Le fisse del mese che devono ancora arrivare (per "In arrivo questo mese"). */
export function upcomingInMonth(list: RecurringPayment[], month: MonthRange, now = new Date()) {
  const y = month.start.getFullYear(), m = month.start.getMonth()
  return list
    .filter((r) => r.active && startOf(r) <= month.start)
    .map((r) => ({ r, at: occurrenceDate(r, y, m) }))
    .filter((x) => x.at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** Totale al mese delle fisse attive, per tipo. */
export function monthlyFixed(list: RecurringPayment[]) {
  let expense = 0, income = 0
  for (const r of list) {
    if (!r.active) continue
    if (r.kind === 'income') income += r.amount_nok
    else expense += r.amount_nok
  }
  return { expense: Math.round(expense * 100) / 100, income: Math.round(income * 100) / 100 }
}

/** 'YYYY-MM-01' del mese (offset 0 = questo, 1 = il prossimo). */
export const monthStartYmd = (now: Date, offset = 0) => {
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}
