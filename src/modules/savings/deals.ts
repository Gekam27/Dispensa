import type { LineSpend } from '../../data'
import { round2 } from '../../domain/money'
import type { ListEntry } from '../../domain/prices/shoppingPlan'
import type { ShelfPoint } from '../../domain/savings/checkout'
import { analyzeDeal, type DealAnalysis } from '../../domain/savings/trueDeal'

export interface ProductDeal {
  productId: string
  chainId: string
  analysis: DealAnalysis
}

/** Analisi per ogni coppia prodotto/catena. L'ultimo prezzo noto vale fino a oggi. */
export function dealsFromHistory(history: ShelfPoint[], today = new Date().toISOString().slice(0, 10)): ProductDeal[] {
  const groups = new Map<string, ShelfPoint[]>()
  for (const h of history) {
    const k = `${h.product_id}|${h.chain_id}`
    groups.set(k, [...(groups.get(k) ?? []), h])
  }
  const out: ProductDeal[] = []
  for (const [k, pts] of groups) {
    const sorted = pts.map((p) => ({ day: p.day, price: p.price })).sort((a, b) => a.day.localeCompare(b.day))
    const last = sorted.at(-1)!
    if (last.day < today) sorted.push({ day: today, price: last.price })
    const analysis = analyzeDeal(sorted)
    if (!analysis) continue
    const [productId, chainId] = k.split('|')
    out.push({ productId, chainId, analysis })
  }
  return out
}

/** Se la lista è vuota: la spesa di una settimana tipo, dalle ultime 4 settimane di scontrini. */
export function typicalWeek(lines: Pick<LineSpend, 'item_id' | 'quantity' | 'unit_size'>[], weeks = 4): ListEntry[] {
  const qty = new Map<string, number>()
  for (const l of lines) {
    if (!l.item_id) continue
    qty.set(l.item_id, (qty.get(l.item_id) ?? 0) + l.quantity * (l.unit_size ?? 1))
  }
  return [...qty]
    .map(([itemId, q]) => ({ itemId, qty: round2(q / weeks) }))
    .filter((e) => e.qty > 0)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 15)
}

