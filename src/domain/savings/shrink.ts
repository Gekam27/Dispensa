// Confezioni rimpicciolite ("shrinkflation"): stesso prodotto, meno contenuto.
import { round2 } from '../money.ts'

export interface SizeChange {
  product_id: string
  old_size: number
  new_size: number
  unit: 'kg' | 'l' | 'pz' | null
  price_before: number | null
  price_after: number | null
  detected_at: string
}

export interface ShrinkReport {
  productId: string
  /** % di contenuto perso (positivo = più piccolo). */
  sizeLossPct: number
  /** % di aumento del prezzo al kg/l/pz (null se mancano i prezzi). */
  unitPriceRisePct: number | null
  /** Prezzo della confezione quasi uguale mentre il contenuto cala: il caso tipico. */
  hidden: boolean
  change: SizeChange
}

/** Solo i cali di contenuto di almeno minLossPct %. Il più grave per primo. */
export function shrinkReports(changes: SizeChange[], minLossPct = 2): ShrinkReport[] {
  const out: ShrinkReport[] = []
  for (const c of changes) {
    if (!(c.old_size > 0) || !(c.new_size > 0)) continue
    const loss = round2(((c.old_size - c.new_size) / c.old_size) * 100)
    if (loss < minLossPct) continue
    let rise: number | null = null
    if (c.price_before && c.price_after) {
      const before = c.price_before / c.old_size
      const after = c.price_after / c.new_size
      rise = round2(((after - before) / before) * 100)
    }
    const hidden = c.price_before != null && c.price_after != null && c.price_after >= c.price_before * 0.97
    out.push({ productId: c.product_id, sizeLossPct: loss, unitPriceRisePct: rise, hidden, change: c })
  }
  return out.sort((a, b) => (b.unitPriceRisePct ?? b.sizeLossPct) - (a.unitPriceRisePct ?? a.sizeLossPct))
}

/**
 * Nel cron: confronta il contenuto salvato di un prodotto con quello appena letto.
 * Restituisce il cambio se il contenuto è diverso di almeno l'1%.
 */
export function detectSizeChange(
  saved: number | null,
  fresh: number | null,
): { old_size: number; new_size: number } | null {
  if (!saved || !fresh || saved <= 0 || fresh <= 0) return null
  if (Math.abs(saved - fresh) / saved < 0.01) return null
  return { old_size: saved, new_size: fresh }
}
