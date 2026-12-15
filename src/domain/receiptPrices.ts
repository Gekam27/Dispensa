import type { Price, Receipt, ReceiptLine, NewRow } from '../data/types'
import { pricePerUnit } from './units'

/** Da uno scontrino confermato, i prezzi osservati (fonte 'receipt') da salvare in prices. */
export function pricesFromReceipt(
  receipt: Pick<Receipt, 'chain_id' | 'purchased_at'>,
  lines: Pick<ReceiptLine, 'id' | 'item_id' | 'product_id' | 'quantity' | 'unit_size' | 'line_total' | 'is_pant'>[],
): NewRow<Price>[] {
  const day = receipt.purchased_at.slice(0, 10)
  return lines.flatMap((l) => {
    if (l.is_pant || !l.item_id || l.line_total <= 0) return []
    const ppu = pricePerUnit(l.line_total, l.quantity, l.unit_size)
    if (ppu === null) return []
    return [{
      chain_id: receipt.chain_id,
      item_id: l.item_id,
      product_id: l.product_id,
      price: Math.round((l.line_total / (l.quantity || 1)) * 100) / 100,
      price_per_unit: ppu,
      source: 'receipt' as const,
      observed_at: day,
      receipt_line_id: l.id,
      ean: null,
      external_ref: null,
    }]
  })
}
