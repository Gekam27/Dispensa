// Divide la lista della spesa tra le catene più convenienti.
// Prova tutte le combinazioni di 1..maxStores catene e aggiunge un negozio in più solo
// se il risparmio supera la soglia dell'utente ("vale la pena il secondo negozio?").
// "Il tuo tempo vale": se l'utente dà un valore al suo tempo (kr/ora) e i minuti di tragitto
// per catena, ogni piano costa anche il tempo per andarci, e si sceglie sul costo totale.

import { round2 } from '../money.ts'
import type { PriceTable } from './baseline.ts'
import { formatMoney } from '../currency.ts'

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
  /** Solo la spesa. */
  total: number
  estimatedLines: number
  /** Minuti di tragitto per tutti i negozi del piano (andata e ritorno). */
  travelMinutes: number
  /** Valore di quei minuti, in kr. 0 se l'utente non usa "il tuo tempo vale". */
  travelCost: number
  /** Spesa + tempo: il numero su cui si sceglie. */
  effectiveTotal: number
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
  /** Quanto vale un'ora del tuo tempo, in kr. 0 o assente: il tempo non conta. */
  hourlyValue?: number
  /** Minuti di tragitto (andata e ritorno) per catena. Assente: 0. */
  travelMinutes?: Record<string, number>
}

const EMPTY: Plan = { stores: [], total: 0, estimatedLines: 0, travelMinutes: 0, travelCost: 0, effectiveTotal: 0 }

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

  const hourly = Math.max(0, opts.hourlyValue ?? 0)
  const minutesOf = (chainId: string) => Math.max(0, opts.travelMinutes?.[chainId] ?? 0)
  const withTravel = (p: Omit<Plan, 'travelMinutes' | 'travelCost' | 'effectiveTotal'>): Plan => {
    const travelMinutes = p.stores.reduce((s, st) => s + minutesOf(st.chainId), 0)
    const travelCost = round2((hourly * travelMinutes) / 60)
    return { ...p, travelMinutes, travelCost, effectiveTotal: round2(p.total + travelCost) }
  }

  const bestBySize: Plan[] = []
  if (priced.length) {
    for (let k = 1; k <= maxStores; k++) {
      let best: Plan | null = null
      for (const subset of combinations(chainIds, k)) {
        const plan = withTravel(buildPlan(priced, subset, costAt))
        // Un negozio senza righe vuol dire che è un piano più piccolo, già contato.
        if (plan.stores.length !== k) continue
        if (
          !best ||
          plan.effectiveTotal < best.effectiveTotal ||
          (plan.effectiveTotal === best.effectiveTotal && plan.estimatedLines < best.estimatedLines)
        ) best = plan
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
    const timeCost = round2(plan.travelCost - recommended.travelCost)
    const net = round2(recommended.effectiveTotal - plan.effectiveTotal)
    if (net > 0 && net >= opts.minSavingPerExtraStore * extra) {
      recommended = plan
      reason = `Con ${plan.stores.length} negozi risparmi ${kr(bestSingle.total - plan.total)}, sopra la tua soglia di ${kr(opts.minSavingPerExtraStore)} per negozio in più.`
      if (timeCost > 0) reason += ` Già tolti ${kr(timeCost)} di tempo per il tragitto in più.`
    } else if (recommended === bestSingle && saving > 0) {
      reason =
        timeCost > 0 && saving <= timeCost
          ? `Un secondo negozio farebbe risparmiare ${kr(saving)}, ma ti costa ${plan.travelMinutes - recommended.travelMinutes} minuti in più: col tuo tempo a ${kr(hourly)}/ora valgono ${kr(timeCost)}. Non ne vale la pena.`
          : timeCost > 0
            ? `Un secondo negozio farebbe risparmiare ${kr(saving)}, ma tolti ${kr(timeCost)} di tempo restano ${kr(net)}, sotto la tua soglia di ${kr(opts.minSavingPerExtraStore)}.`
            : `Un secondo negozio farebbe risparmiare solo ${kr(saving)}, sotto la tua soglia di ${kr(opts.minSavingPerExtraStore)}.`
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

function buildPlan(
  list: ListEntry[],
  subset: string[],
  costAt: (itemId: string, chainId: string) => Omit<PlannedLine, 'itemId' | 'qty' | 'cost'>,
): Omit<Plan, 'travelMinutes' | 'travelCost' | 'effectiveTotal'> {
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

const kr = (n: number) => formatMoney(round2(n), 'spesa')
