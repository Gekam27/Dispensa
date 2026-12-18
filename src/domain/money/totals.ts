// Totali del mese di calendario senza doppio conteggio:
// pagamenti (status ≠ ignored, importo letto) + scontrini confermati SENZA pagamento abbinato (busta Spesa).
import type { MerchantRule, Payment, Receipt, SpendCategory } from '../../data/types'
import { classifyPayment } from './classify'
import { DEFAULT_CATEGORIES } from './categories'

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
  | { kind: 'payment'; id: string; at: string; amount: number | null; category: SpendCategory | null; payment: Payment; income?: boolean }
  | { kind: 'receipt'; id: string; at: string; amount: number; category: 'spesa'; receipt: Receipt }

export interface MonthTotals {
  /** Uscite del mese (spese meno rimborsi). Le entrate NON sono qui. */
  total: number
  /** Entrate del mese. */
  income: number
  byCategory: Record<SpendCategory, number>
  /** Rimborsi (negativi), già sottratti dal totale. */
  refunds: number
  movements: Movement[]
  /** Pagamenti contati con categoria ancora da decidere (finiscono in Altro). */
  uncategorized: number
  /** Uscite delle spese fisse (già nel totale): non si proiettano sul resto del mese. */
  fixed: number
  fixedByCategory: Record<SpendCategory, number>
}

export function monthTotals(payments: Payment[], receipts: Receipt[], rules: Rule[], month: MonthRange): MonthTotals {
  const linked = new Set(payments.flatMap((p) => (p.receipt_id ? [p.receipt_id] : [])))
  const byCategory = Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c.id, 0])) as Record<SpendCategory, number>
  const add = (k: SpendCategory, v: number) => { byCategory[k] = (byCategory[k] ?? 0) + v }
  const movements: Movement[] = []
  let total = 0
  let income = 0
  let refunds = 0
  let uncategorized = 0
  let fixed = 0
  const fixedByCategory: Record<SpendCategory, number> = {}
  for (const p of payments) {
    if (!inMonth(p.paid_at, month)) continue
    if (p.kind === 'income') {
      const category = p.category ?? 'entrate-altro'
      movements.push({ kind: 'payment', id: p.id, at: p.paid_at, amount: p.amount_nok, category, payment: p, income: true })
      if (p.status === 'ignored' || p.amount_nok == null) continue
      income += p.amount_nok
      add(category, p.amount_nok)
      continue
    }
    const category = classifyPayment(p, rules).category
    movements.push({ kind: 'payment', id: p.id, at: p.paid_at, amount: p.amount_nok, category, payment: p })
    if (p.status === 'ignored' || p.amount_nok == null) continue
    total += p.amount_nok
    add(category ?? 'altro', p.amount_nok)
    if (p.source === 'recurring') {
      fixed += p.amount_nok
      fixedByCategory[category ?? 'altro'] = r2((fixedByCategory[category ?? 'altro'] ?? 0) + p.amount_nok)
    }
    if (p.amount_nok < 0) refunds += p.amount_nok
    if (!category) uncategorized++
  }
  for (const r of receipts) {
    if (r.status !== 'confirmed' || linked.has(r.id) || !inMonth(r.purchased_at, month)) continue
    movements.push({ kind: 'receipt', id: r.id, at: r.purchased_at, amount: r.total, category: 'spesa', receipt: r })
    total += r.total
    add('spesa', r.total)
  }
  for (const k of Object.keys(byCategory) as SpendCategory[]) byCategory[k] = r2(byCategory[k])
  movements.sort((a, b) => b.at.localeCompare(a.at))
  return { total: r2(total), income: r2(income), byCategory, refunds: r2(refunds), movements, uncategorized, fixed: r2(fixed), fixedByCategory }
}

/** Perché un pagamento è "da sistemare" (null = a posto). */
export function needsAttention(p: Payment, category: SpendCategory | null): 'amount' | 'duplicate' | 'category' | null {
  if (p.status === 'ignored') return null
  if (p.amount_nok == null) return 'amount'
  if (p.status === 'review' && p.flag === 'duplicate') return 'duplicate'
  if (!category && p.kind !== 'income') return 'category'
  return null
}

export type BudgetState = 'ok' | 'warn' | 'over'

export interface BudgetStatus {
  budget: number
  spent: number
  /** Quanto resta (negativo = oltre). */
  left: number
  /** 0-1: quota del budget usata. */
  used: number
  /** 0-1: quota del mese passata (dove "dovresti" essere oggi). */
  elapsed: number
  /** Giorni rimasti, oggi compreso (0 per un mese passato). */
  daysLeft: number
  /** Quanto puoi spendere al giorno da oggi a fine mese. */
  perDay: number
  /** Di questo passo, quanto avrai speso a fine mese. */
  projected: number
  state: BudgetState
}

/**
 * Stato di un budget (totale o di una categoria) nel mese: resta, al giorno, previsione e semaforo.
 * `fixed` = spese fisse già contate in `spent`, `upcoming` = fisse ancora da arrivare: entrano nella
 * previsione così come sono, senza essere moltiplicate per il ritmo dei giorni (l'affitto del 1° non è un ritmo).
 */
export function budgetStatus(spent: number, budget: number, month: MonthRange, now = new Date(), fixed = 0, upcoming = 0): BudgetStatus {
  const total = Math.round((month.end.getTime() - month.start.getTime()) / 86_400_000)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const past = now.getTime() >= month.end.getTime()
  const future = now.getTime() < month.start.getTime()
  const daysLeft = past ? 0 : future ? total : Math.max(1, Math.round((month.end.getTime() - today.getTime()) / 86_400_000))
  const elapsedDays = past ? total : future ? 0 : Math.max(0, (now.getTime() - month.start.getTime()) / 86_400_000)
  const elapsed = Math.min(1, elapsedDays / total)
  const left = r2(budget - spent)
  // Previsione: ritmo dei giorni passati (almeno 3, per non esagerare il primo del mese).
  const variable = spent - fixed
  const projected = past ? spent : r2(spent + upcoming + Math.max(0, variable / Math.max(3, elapsedDays)) * Math.max(0, total - elapsedDays))
  const state: BudgetState = spent > budget ? 'over' : projected > budget * 1.02 && !past ? 'warn' : 'ok'
  return {
    budget, spent, left, used: budget > 0 ? spent / budget : spent > 0 ? 1 : 0, elapsed, daysLeft,
    perDay: daysLeft > 0 ? Math.max(0, left) / daysLeft : 0, projected, state,
  }
}
