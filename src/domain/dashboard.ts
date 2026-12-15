import type { CurrentPrice, LineSpend } from '../data/types'
import { pricePerUnit } from './units'

// Calcoli della dashboard: spesa per periodo/catena/categoria, avvisi "potevi pagare meno", ritmo d'acquisto.
// Tutti puri: ricevono le righe di v_line_spend (già senza pant, con real_total al netto del bonus).

export const DAY = 86_400_000
export type Period = 'week' | 'month'

export function periodStart(d: Date, p: Period) {
  if (p === 'month') return new Date(d.getFullYear(), d.getMonth(), 1)
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)) // lunedì
  return x
}
export function shiftPeriod(d: Date, p: Period, n: number) {
  return p === 'week' ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1)
}

export interface Bucket { start: Date; end: Date; total: number }

/** Spesa per settimana o mese, dal più vecchio; gli ultimi `count` periodi compreso quello in corso. */
export function spendOverTime(lines: Pick<LineSpend, 'purchased_at' | 'real_total'>[], p: Period, count: number, now = new Date()): Bucket[] {
  const cur = periodStart(now, p)
  const buckets = Array.from({ length: count }, (_, i) => {
    const start = shiftPeriod(cur, p, i - count + 1)
    return { start, end: shiftPeriod(start, p, 1), total: 0 }
  })
  for (const l of lines) {
    const t = new Date(l.purchased_at)
    const b = buckets.find((b) => t >= b.start && t < b.end)
    if (b) b.total += l.real_total
  }
  return buckets
}

/** Spesa per catena o categoria tra due date, dalla più alta. */
export function spendBy(lines: LineSpend[], key: 'chain' | 'category', from: Date, to: Date) {
  const sums = new Map<string, number>()
  for (const l of lines) {
    const t = new Date(l.purchased_at)
    if (t < from || t >= to) continue
    const id = (key === 'chain' ? l.chain_id : l.category_id) ?? 'altro'
    sums.set(id, (sums.get(id) ?? 0) + l.real_total)
  }
  return [...sums].map(([id, total]) => ({ id, total })).sort((a, b) => b.total - a.total)
}

/** Previsione a fine mese al ritmo attuale. */
export function monthProjection(spent: number, now = new Date()) {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  return { projected: (spent / now.getDate()) * days, elapsed: now.getDate() / days }
}

export interface PaidPoint { item_id: string; chain_id: string; t: number; ppu: number }

/** Prezzo al kg/l/pz pagato su ogni riga di scontrino con voce e formato noti. */
export function paidPoints(lines: LineSpend[]): PaidPoint[] {
  return lines.flatMap((l) => {
    const ppu = l.item_id ? pricePerUnit(l.line_total, l.quantity, l.unit_size) : null
    return ppu === null ? [] : [{ item_id: l.item_id!, chain_id: l.chain_id, t: Date.parse(l.purchased_at), ppu }]
  })
}

export interface SavingsSummary {
  /** Kr in meno rispetto al tuo prezzo solito, sommando solo le righe pagate meno. */
  saved: number
  /** Kr in più, sulle righe pagate più del solito. */
  overpaid: number
  /** Righe confrontate (con almeno 2 acquisti precedenti della stessa voce). */
  compared: number
}

/**
 * "Risparmiato con Dispensa": per ogni riga del periodo, il prezzo al kg/l/pz contro la mediana di
 * quello che hai pagato per la stessa voce nei `lookbackDays` prima (in qualsiasi catena),
 * moltiplicato per la quantità. Onesto: conta anche quando hai pagato di più.
 */
export function savingsVsUsual(
  lines: Pick<LineSpend, 'item_id' | 'chain_id' | 'purchased_at' | 'line_total' | 'quantity' | 'unit_size'>[],
  from: Date, to: Date, lookbackDays = 120,
): SavingsSummary {
  const pts = lines.flatMap((l) => {
    const ppu = l.item_id ? pricePerUnit(l.line_total, l.quantity, l.unit_size) : null
    return ppu === null ? [] : [{ item: l.item_id!, t: Date.parse(l.purchased_at), ppu, amount: l.quantity * (l.unit_size ?? 1) }]
  }).sort((a, b) => a.t - b.t)
  const byItem = new Map<string, typeof pts>()
  for (const p of pts) byItem.set(p.item, [...(byItem.get(p.item) ?? []), p])
  const out: SavingsSummary = { saved: 0, overpaid: 0, compared: 0 }
  for (const p of pts) {
    if (p.t < from.getTime() || p.t >= to.getTime()) continue
    const prior = byItem.get(p.item)!.filter((q) => q.t < p.t && q.t >= p.t - lookbackDays * DAY).map((q) => q.ppu).sort((a, b) => a - b)
    if (prior.length < 2) continue
    const usual = prior[Math.floor(prior.length / 2)]
    const diff = (usual - p.ppu) * p.amount
    out.compared++
    if (diff > 0) out.saved += diff
    else out.overpaid -= diff
  }
  out.saved = Math.round(out.saved * 100) / 100
  out.overpaid = Math.round(out.overpaid * 100) / 100
  return out
}

export interface PaidLessAlert { item_id: string; paid: PaidPoint; better: PaidPoint; saving: number }

/**
 * "Hai pagato di meno 2 settimane fa da X": per ogni voce comprata negli ultimi `recentDays`,
 * il tuo prezzo più basso nei `lookbackDays` prima, se è almeno `minGap` più basso.
 */
export function paidLessAlerts(points: PaidPoint[], now = new Date(), recentDays = 7, lookbackDays = 30, minGap = 0.08): PaidLessAlert[] {
  const latest = new Map<string, PaidPoint>()
  for (const p of points) {
    if (now.getTime() - p.t > recentDays * DAY) continue
    const cur = latest.get(p.item_id)
    if (!cur || p.t > cur.t) latest.set(p.item_id, p)
  }
  const out: PaidLessAlert[] = []
  for (const paid of latest.values()) {
    let better: PaidPoint | undefined
    for (const p of points) {
      if (p.item_id !== paid.item_id || p.t >= paid.t - DAY / 2 || paid.t - p.t > lookbackDays * DAY) continue
      if (!better || p.ppu < better.ppu) better = p
    }
    if (better && better.ppu <= paid.ppu * (1 - minGap)) out.push({ item_id: paid.item_id, paid, better, saving: 1 - better.ppu / paid.ppu })
  }
  return out.sort((a, b) => b.saving - a.saving)
}

export interface RhythmHint { item_id: string; every: number; since: number }

/** "Probabilmente ti serve il riso": voci comprate in almeno 3 giorni diversi il cui intervallo tipico (mediana) è quasi passato. */
export function rhythmHints(lines: Pick<LineSpend, 'item_id' | 'purchased_at'>[], now = new Date()): RhythmHint[] {
  const days = new Map<string, Set<number>>()
  for (const l of lines) {
    if (!l.item_id) continue
    const d = new Date(l.purchased_at)
    const day = Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY)
    days.set(l.item_id, (days.get(l.item_id) ?? new Set()).add(day))
  }
  const today = Math.round(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / DAY)
  const out: RhythmHint[] = []
  for (const [item_id, set] of days) {
    if (set.size < 3) continue
    const d = [...set].sort((a, b) => a - b)
    const gaps = d.slice(1).map((x, i) => x - d[i]).sort((a, b) => a - b)
    const every = gaps[Math.floor(gaps.length / 2)]
    const since = today - d[d.length - 1]
    if (every >= 2 && since >= every * 0.9) out.push({ item_id, every, since })
  }
  return out.sort((a, b) => b.since / b.every - a.since / a.every)
}

/**
 * Quanto ne compri di solito (mediana), nell'unità della voce: 0.4 kg di macinato, 2 pz di latte.
 * Arrotondato a 0,1 per kg/l e all'intero per i pezzi. null se non l'hai mai comprato.
 */
export function usualQty(lines: Pick<LineSpend, 'item_id' | 'quantity' | 'unit_size'>[], itemId: string, unit: 'kg' | 'l' | 'pz'): number | null {
  const amounts = lines
    .filter((l) => l.item_id === itemId) // v_line_spend non contiene il pant
    .map((l) => l.quantity * (l.unit_size ?? 1))
    .filter((a) => a > 0)
    .sort((a, b) => a - b)
  if (!amounts.length) return null
  const m = amounts[Math.floor(amounts.length / 2)]
  return unit === 'pz' ? Math.max(1, Math.round(m)) : Math.max(0.1, Math.round(m * 10) / 10)
}

/** Prezzi attuali di una voce, dal più economico. */
export const cheapestFirst = (prices: CurrentPrice[]) => [...prices].sort((a, b) => a.price_per_unit - b.price_per_unit)
