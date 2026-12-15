// Divide la lista della spesa tra le catene più convenienti.
// Prova tutte le combinazioni di 1..maxStores catene e aggiunge un negozio in più solo
// se il risparmio supera la soglia dell'utente ("vale la pena il secondo negozio?").

import { round2 } from '../money.ts'
import type { PriceTable } from './baseline.ts'

export interface ListEntry {
  itemId: string
  /** Quantità nell'unità della voce (0.4 kg di macinato, 2 pz). */
  qty: number
}

export interface PlannedLine {
  itemId: string
  qty: number
  realPerUnit: number
  cost: number
  /** true se la catena non ha un prezzo per la voce: si usa la mediana delle altre. */
  estimated: boolean
  stale: boolean
}

export interface StorePlan {
  chainId: string
  lines: PlannedLine[]
  subtotal: number
}

export interface Plan {
  stores: StorePlan[]
  total: number
  estimatedLines: number
}

export interface PlanResult {
  recommended: Plan
  bestSingle: Plan
  /** Il piano migliore con 1, 2, ... negozi. */
  bestBySize: Plan[]
  /** Risparmio del piano consigliato rispetto al miglior negozio unico. */
  savingsVsSingle: number
  /** Voci senza prezzo in nessuna catena: escluse dal calcolo. */
  unpriced: string[]
  reason: string
}

export interface PlanOptions {
  /** user_settings.second_store_min_saving: NOK minimi per ogni negozio in più. */
  minSavingPerExtraStore: number
  maxStores?: number
  /** Catene da considerare (dove l'utente va davvero). */
  chainIds: string[]
}

const EMPTY: Plan = { stores: [], total: 0, estimatedLines: 0 }

export function planShopping(list: ListEntry[], prices: PriceTable, opts: PlanOptions): PlanResult {
  const chainIds = [...new Set(opts.chainIds)]
  const maxStores = Math.min(Math.max(1, opts.maxStores ?? 2), chainIds.length)

  const qtyByItem = new Map<string, number>()
  for (const e of list) if (e.qty > 0) qtyByItem.set(e.itemId, (qtyByItem.get(e.itemId) ?? 0) + e.qty)

  const unpriced: string[] = []
  const priced: ListEntry[] = []
  const fallback = new Map<string, number>()
  for (const [itemId, qty] of qtyByItem) {
    const known = chainIds.flatMap((c) => {
      const p = prices.get(itemId)?.get(c)
      return p ? [p.realPerUnit] : []
    })
    if (known.length === 0) {
      unpriced.push(itemId)
      continue
    }
    priced.push({ itemId, qty })
    fallback.set(itemId, median(known))
  }

  const costAt = (itemId: string, chainId: string): Omit<PlannedLine, 'itemId' | 'qty' | 'cost'> => {
    const p = prices.get(itemId)?.get(chainId)
    return p
      ? { realPerUnit: p.realPerUnit, estimated: false, stale: p.stale }
      : { realPerUnit: fallback.get(itemId)!, estimated: true, stale: false }
  }

  const bestBySize: Plan[] = []
  if (priced.length) {
    for (let k = 1; k <= maxStores; k++) {
      let best: Plan | null = null
      for (const subset of combinations(chainIds, k)) {
        const plan = buildPlan(priced, subset, costAt)
        // Un negozio senza righe vuol dire che è un piano più piccolo, già contato.
        if (plan.stores.length !== k) continue
        if (!best || plan.total < best.total || (plan.total === best.total && plan.estimatedLines < best.estimatedLines)) best = plan
      }
      if (best) bestBySize.push(best)
    }
  }

  const bestSingle = bestBySize[0] ?? EMPTY
  let recommended = bestSingle
  let reason = priced.length ? 'Conviene fare tutta la spesa in un solo negozio.' : 'Nessuna voce con un prezzo: niente da dividere.'
  for (const plan of bestBySize.slice(1)) {
    const extra = plan.stores.length - recommended.stores.length
    const saving = round2(recommended.total - plan.total)
    if (saving > 0 && saving >= opts.minSavingPerExtraStore * extra) {
      recommended = plan
      reason = `Con ${plan.stores.length} negozi risparmi ${kr(bestSingle.total - plan.total)}, sopra la tua soglia di ${kr(opts.minSavingPerExtraStore)} per negozio in più.`
    } else if (recommended === bestSingle && saving > 0) {
      reason = `Un secondo negozio farebbe risparmiare solo ${kr(saving)}, sotto la tua soglia di ${kr(opts.minSavingPerExtraStore)}.`
    }
  }

  return {
    recommended,
    bestSingle,
    bestBySize,
    savingsVsSingle: round2(bestSingle.total - recommended.total),
    unpriced,
    reason,
  }
}

function buildPlan(list: ListEntry[], subset: string[], costAt: (itemId: string, chainId: string) => Omit<PlannedLine, 'itemId' | 'qty' | 'cost'>): Plan {
  const stores = new Map<string, StorePlan>()
  let total = 0
  let estimatedLines = 0
  for (const { itemId, qty } of list) {
    let chainId = subset[0]
    let c = costAt(itemId, chainId)
    for (const other of subset.slice(1)) {
      const o = costAt(itemId, other)
      // A parità di prezzo meglio un dato vero che una stima.
      if (o.realPerUnit < c.realPerUnit || (o.realPerUnit === c.realPerUnit && c.estimated && !o.estimated)) {
        c = o
        chainId = other
      }
    }
    const cost = round2(c.realPerUnit * qty)
    const sp = stores.get(chainId) ?? { chainId, lines: [], subtotal: 0 }
    sp.lines.push({ itemId, qty, cost, ...c })
    sp.subtotal = round2(sp.subtotal + cost)
    stores.set(chainId, sp)
    total += cost
    if (c.estimated) estimatedLines++
  }
  return { stores: [...stores.values()].sort((a, b) => b.subtotal - a.subtotal), total: round2(total), estimatedLines }
}

function* combinations<T>(arr: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield [...acc]
    return
  }
  for (let i = start; i <= arr.length - (k - acc.length); i++) {
    acc.push(arr[i])
    yield* combinations(arr, k, i + 1, acc)
    acc.pop()
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : round2((s[m - 1] + s[m]) / 2)
}

const kr = (n: number) => `${round2(n).toFixed(2).replace('.', ',')} kr`
