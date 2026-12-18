// Statistiche dei soldi: tutto calcolato dai movimenti del mese (monthTotals), niente doppio conteggio.
import { normalizeMerchant } from './merchant'
import type { Movement, MonthRange, MonthTotals } from './totals'

const r2 = (n: number) => Math.round(n * 100) / 100

/** Movimento che conta come uscita (non ignorato, importo letto, non entrata). */
export function expenseAmount(m: Movement): number {
  if (m.kind === 'receipt') return m.amount
  if (m.income || m.payment.status === 'ignored' || m.amount == null) return 0
  return m.amount
}

/** Spesa cumulata giorno per giorno (1..giorni del mese), fino a `upTo` se il mese è in corso. */
export function cumulative(movements: Movement[], month: MonthRange, upTo?: Date): { day: number; value: number }[] {
  const days = Math.round((month.end.getTime() - month.start.getTime()) / 86_400_000)
  const perDay = new Array(days).fill(0)
  for (const m of movements) {
    const d = new Date(m.at)
    const i = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - month.start.getTime()) / 86_400_000)
    if (i >= 0 && i < days) perDay[i] += expenseAmount(m)
  }
  const last = upTo && upTo < month.end ? Math.max(1, upTo.getDate()) : days
  const out: { day: number; value: number }[] = []
  let sum = 0
  for (let i = 0; i < last; i++) {
    sum += perDay[i]
    out.push({ day: i + 1, value: r2(sum) })
  }
  return out
}

/** Quanto avevi speso il mese scorso allo stesso giorno (per "rispetto al mese scorso"). */
export function spentByDay(movements: Movement[], month: MonthRange, day: number): number {
  const c = cumulative(movements, month)
  return c.length ? c[Math.min(day, c.length) - 1].value : 0
}

export interface MerchantStat { key: string; name: string; total: number; count: number }

/** Dove spendi di più: esercenti (e catene degli scontrini) per totale. */
export function topMerchants(movements: Movement[], chainName: (id: string) => string, limit = 8): MerchantStat[] {
  const by = new Map<string, MerchantStat>()
  for (const m of movements) {
    const v = expenseAmount(m)
    if (v <= 0) continue
    const name = m.kind === 'receipt' ? chainName(m.receipt.chain_id) : m.payment.merchant
    // Catena dello scontrino o del pagamento: "REMA 1000 SOLSIDEN" e lo scontrino Rema finiscono insieme.
    const chain = m.kind === 'receipt' ? m.receipt.chain_id : m.payment.chain_id
    const key = chain ? `chain:${chain}` : normalizeMerchant(name).split(' ').slice(0, 2).join(' ') || name
    const cur = by.get(key) ?? { key, name: chain ? chainName(chain) : name, total: 0, count: 0 }
    if (!chain && cur.name !== name) cur.name = commonPrefix(cur.name, name)
    cur.total = r2(cur.total + v)
    cur.count++
    by.set(key, cur)
  }
  return [...by.values()].sort((a, b) => b.total - a.total).slice(0, limit)
}

export const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom']

/** Spesa media per giorno della settimana (lunedì primo), sui giorni passati del periodo. */
export function byWeekday(movements: Movement[], from: Date, to: Date): number[] {
  const sums = new Array(7).fill(0)
  const counts = new Array(7).fill(0)
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d.setDate(d.getDate() + 1)) counts[(d.getDay() + 6) % 7]++
  for (const m of movements) {
    const t = new Date(m.at)
    if (t < from || t >= to) continue
    // Le spese fisse (affitto il 1°) falserebbero il giorno: si guardano solo le spese di tutti i giorni.
    if (m.kind === 'payment' && m.payment.source === 'recurring') continue
    sums[(t.getDay() + 6) % 7] += expenseAmount(m)
  }
  return sums.map((s, i) => (counts[i] ? r2(s / counts[i]) : 0))
}

export interface CategoryCompare { id: string; now: number; avg: number; diff: number }

/** Questo mese contro la media dei mesi precedenti, per categoria (solo uscite). */
export function compareCategories(current: MonthTotals, previous: MonthTotals[], ids: string[]): CategoryCompare[] {
  return ids.map((id) => {
    const now = current.byCategory[id] ?? 0
    const vals = previous.map((m) => m.byCategory[id] ?? 0)
    const avg = vals.length ? r2(vals.reduce((s, v) => s + v, 0) / vals.length) : 0
    return { id, now, avg, diff: r2(now - avg) }
  }).filter((c) => c.now !== 0 || c.avg !== 0)
}

/** Parole iniziali in comune ("Espresso House Solsiden" + "Espresso House Nordre" → "Espresso House"). */
function commonPrefix(a: string, b: string): string {
  const x = a.split(/\s+/), y = b.split(/\s+/)
  const out: string[] = []
  for (let i = 0; i < Math.min(x.length, y.length) && x[i].toLowerCase() === y[i].toLowerCase(); i++) out.push(x[i])
  return out.length ? out.join(' ') : a
}
