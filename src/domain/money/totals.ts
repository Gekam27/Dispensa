// Totali del mese di calendario senza doppio conteggio:
// pagamenti (status ≠ ignored, importo letto) + scontrini confermati SENZA pagamento abbinato (busta Spesa).
import type { MerchantRule, Payment, Receipt, SpendCategory } from '../../data/types'
import { classifyPayment } from './classify'
import { SPEND_CATEGORIES } from './categories'

type Rule = Pick<MerchantRule, 'merchant_key' | 'category' | 'chain_id'>

export interface MonthRange { start: Date; end: Date }

/** Mese di calendario (ora locale) che contiene la data, spostato di `offset` mesi. */
export function monthRange(now: Date, offset = 0): MonthRange {
  return { start: new Date(now.getFullYear(), now.getMonth() + offset, 1), end: new Date(now.getFullYear(), now.getMonth() + offset + 1, 1) }
}

const inMonth = (iso: string, m: MonthRange) => { const t = Date.parse(iso); return t >= m.start.getTime() && t < m.end.getTime() }
const r2 = (n: number) => Math.round(n * 100) / 100

/** Un movimento della scheda Soldi: pagamento o scontrino senza pagamento. */
export type Movement =
  | { kind: 'payment'; id: string; at: string; amount: number | null; category: SpendCategory | null; payment: Payment }
  | { kind: 'receipt'; id: string; at: string; amount: number; category: 'spesa'; receipt: Receipt }

export interface MonthTotals {
  total: number
  byCategory: Record<SpendCategory, number>
  /** Rimborsi (negativi), già sottratti dal totale. */
  refunds: number
  movements: Movement[]
  /** Pagamenti contati con categoria ancora da decidere (finiscono in Altro). */
  uncategorized: number
}

export function monthTotals(payments: Payment[], receipts: Receipt[], rules: Rule[], month: MonthRange): MonthTotals {
  const linked = new Set(payments.flatMap((p) => (p.receipt_id ? [p.receipt_id] : [])))
  const byCategory = Object.fromEntries(SPEND_CATEGORIES.map((c) => [c.id, 0])) as Record<SpendCategory, number>
  const movements: Movement[] = []
  let total = 0
  let refunds = 0
  let uncategorized = 0
  for (const p of payments) {
    if (!inMonth(p.paid_at, month)) continue
    const category = classifyPayment(p, rules).category
    movements.push({ kind: 'payment', id: p.id, at: p.paid_at, amount: p.amount_nok, category, payment: p })
    if (p.status === 'ignored' || p.amount_nok == null) continue
    total += p.amount_nok
    byCategory[category ?? 'altro'] += p.amount_nok
    if (p.amount_nok < 0) refunds += p.amount_nok
    if (!category) uncategorized++
  }
  for (const r of receipts) {
    if (r.status !== 'confirmed' || linked.has(r.id) || !inMonth(r.purchased_at, month)) continue
    movements.push({ kind: 'receipt', id: r.id, at: r.purchased_at, amount: r.total, category: 'spesa', receipt: r })
    total += r.total
    byCategory.spesa += r.total
  }
  for (const k of Object.keys(byCategory) as SpendCategory[]) byCategory[k] = r2(byCategory[k])
  movements.sort((a, b) => b.at.localeCompare(a.at))
  return { total: r2(total), byCategory, refunds: r2(refunds), movements, uncategorized }
}

/** Perché un pagamento è "da sistemare" (null = a posto). */
export function needsAttention(p: Payment, category: SpendCategory | null): 'amount' | 'duplicate' | 'category' | null {
  if (p.status === 'ignored') return null
  if (p.amount_nok == null) return 'amount'
  if (p.status === 'review' && p.flag === 'duplicate') return 'duplicate'
  if (!category) return 'category'
  return null
}
