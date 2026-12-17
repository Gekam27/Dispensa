// Abbinamento scontrino ↔ pagamento dopo il salvataggio di uno scontrino e dalla scheda Soldi.
import type { DataSource } from '../../data/source'
import type { Receipt } from '../../data/types'
import { paymentCandidates, planMatches, receiptCandidates } from '../../domain/money/match'

const DAY = 86_400_000

/**
 * Dopo aver salvato uno scontrino: se c'è un solo pagamento che può essere la stessa spesa, lo aggancia.
 * 'choose' = più candidati, scegli tu in Soldi. Non fa mai fallire il salvataggio dello scontrino.
 */
export async function linkReceipt(ds: DataSource, receipt: Receipt): Promise<'linked' | 'choose' | 'none'> {
  if (receipt.status !== 'confirmed') return 'none'
  try {
    const t = Date.parse(receipt.purchased_at)
    const range = { from: new Date(t - 2 * DAY).toISOString(), to: new Date(t + 2 * DAY).toISOString() }
    const [payments, rules, receipts] = await Promise.all([ds.listPayments(range), ds.listMerchantRules(), ds.listReceipts(range)])
    if (payments.some((p) => p.receipt_id === receipt.id)) return 'linked'
    const cands = paymentCandidates(receipt, payments, rules)
    if (cands.length === 0) return 'none'
    const linked = new Set(payments.flatMap((p) => (p.receipt_id ? [p.receipt_id] : [])))
    if (cands.length > 1 || receiptCandidates(cands[0], receipts, linked, rules).length > 1) return 'choose'
    await ds.updatePayment(cands[0].id, { receipt_id: receipt.id })
    return 'linked'
  } catch {
    // Migrazione 0008 non ancora eseguita, o offline: lo scontrino è salvato comunque.
    return 'none'
  }
}

/** Abbina tutti gli scontrini che hanno un solo pagamento possibile (all'apertura di Soldi). */
export async function linkAll(ds: DataSource, receipts: Receipt[], payments: Parameters<typeof planMatches>[1], rules: Parameters<typeof planMatches>[2]) {
  const plan = planMatches(receipts, payments, rules)
  for (const m of plan.auto) await ds.updatePayment(m.paymentId, { receipt_id: m.receiptId })
  return plan
}
