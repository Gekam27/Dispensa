// Abbinamento pagamento ↔ scontrino della stessa spesa: così lo scontrino non si conta due volte.
// Stessa catena, importo entro max(1 kr, 1%), entro ±36 ore, pagamento senza scontrino.
import type { MerchantRule, Payment, Receipt } from '../../data/types'
import { classifyPayment } from './classify'

export const MATCH_HOURS = 36

type Rule = Pick<MerchantRule, 'merchant_key' | 'category' | 'chain_id'>
type R = Pick<Receipt, 'id' | 'chain_id' | 'total' | 'purchased_at'>

export function isMatch(p: Payment, r: R, rules: Rule[]): boolean {
  if (p.receipt_id || p.status === 'ignored' || p.amount_nok == null || p.amount_nok <= 0) return false
  if (classifyPayment(p, rules).chainId !== r.chain_id) return false
  if (Math.abs(p.amount_nok - r.total) > Math.max(1, r.total * 0.01)) return false
  return Math.abs(Date.parse(p.paid_at) - Date.parse(r.purchased_at)) <= MATCH_HOURS * 3_600_000
}

/** Pagamenti che possono essere la stessa spesa dello scontrino, dal più vicino. */
export function paymentCandidates(r: R, payments: Payment[], rules: Rule[]): Payment[] {
  const score = (p: Payment) => Math.abs(p.amount_nok! - r.total) * 1000 + Math.abs(Date.parse(p.paid_at) - Date.parse(r.purchased_at)) / 3_600_000
  return payments.filter((p) => isMatch(p, r, rules)).sort((a, b) => score(a) - score(b))
}

/** Scontrini che possono essere la stessa spesa del pagamento (esclusi quelli già abbinati). */
export function receiptCandidates(p: Payment, receipts: R[], linked: Set<string>, rules: Rule[]): R[] {
  return receipts.filter((r) => !linked.has(r.id) && isMatch(p, r, rules))
}

export interface MatchPlan {
  /** Coppie sicure: un solo candidato da entrambe le parti. */
  auto: { paymentId: string; receiptId: string }[]
  /** Scontrini con più pagamenti possibili: scegli tu. */
  ambiguous: { receiptId: string; paymentIds: string[] }[]
}

/** Per tutti gli scontrini senza pagamento: cosa si abbina da solo e cosa chiede una scelta. */
export function planMatches(receipts: (R & { status?: Receipt['status'] })[], payments: Payment[], rules: Rule[]): MatchPlan {
  const linked = new Set(payments.flatMap((p) => (p.receipt_id ? [p.receipt_id] : [])))
  const open = receipts.filter((r) => !linked.has(r.id) && (r.status ?? 'confirmed') === 'confirmed')
  const plan: MatchPlan = { auto: [], ambiguous: [] }
  const used = new Set<string>()
  for (const r of open) {
    const cands = paymentCandidates(r, payments, rules).filter((p) => !used.has(p.id))
    if (cands.length === 1 && receiptCandidates(cands[0], open, linked, rules).length === 1) {
      plan.auto.push({ paymentId: cands[0].id, receiptId: r.id })
      used.add(cands[0].id)
    } else if (cands.length > 1) {
      plan.ambiguous.push({ receiptId: r.id, paymentIds: cands.map((p) => p.id) })
    }
  }
  return plan
}
