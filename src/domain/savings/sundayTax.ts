// "Tassa della domenica": quanto costa comprare adesso nel negozio aperto invece di
// aspettare l'apertura del negozio più conveniente (di solito lunedì mattina).

import { round2 } from '../money.ts'
import type { PriceTable } from '../prices/baseline.ts'
import type { ListEntry } from '../prices/shoppingPlan.ts'
import { isClosedDay, isOpenAt, nextOpening, type Opening, type OpeningHours, type OsloTime } from './openingHours.ts'

export interface StoreInfo {
  id: string
  chain_id: string | null
  name: string
  address: string | null
  opening_hours: OpeningHours
}

export interface StoreChoice {
  store: StoreInfo
  opening: Opening
  /** Costo (prezzi veri, con bonus) delle voci confrontabili. */
  cost: number
  /** Voci della lista che in questa catena hanno un prezzo. */
  covered: number
}

export interface ItemPremium {
  itemId: string
  qty: number
  now: number
  later: number
  premium: number
}

export interface SundayTax {
  closedDay: boolean
  /** Negozi aperti adesso, il più conveniente per primo. */
  openNow: StoreChoice[]
  bestNow: StoreChoice | null
  /** Il negozio più conveniente alla prossima apertura (anche se è aperto adesso). */
  bestLater: StoreChoice | null
  /** Quanto paghi in più comprando tutto adesso (voci con prezzo in entrambi). */
  premium: number
  /** Voce per voce, la più "tassata" prima: compra adesso solo quel che serve davvero. */
  items: ItemPremium[]
  /** Voci senza prezzo nel negozio aperto o in quello più conveniente. */
  unmatched: string[]
}

function basketCost(list: ListEntry[], prices: PriceTable, chainId: string | null) {
  let cost = 0
  let covered = 0
  for (const e of list) {
    const p = chainId ? prices.get(e.itemId)?.get(chainId) : undefined
    if (!p) continue
    cost += p.realPerUnit * e.qty
    covered++
  }
  return { cost: round2(cost), covered }
}

/**
 * Sceglie il negozio aperto adesso che copre più voci al costo minore e lo confronta col
 * negozio più conveniente tra tutti quelli vicini, alla sua prossima apertura.
 */
export function sundayTax(list: ListEntry[], prices: PriceTable, stores: StoreInfo[], now: OsloTime): SundayTax {
  const choices: (StoreChoice & { openNow: boolean })[] = []
  for (const store of stores) {
    if (!store.chain_id) continue
    const opening = nextOpening(store.opening_hours, now)
    if (!opening) continue
    const { cost, covered } = basketCost(list, prices, store.chain_id)
    choices.push({ store, opening, cost, covered, openNow: isOpenAt(store.opening_hours, now) })
  }
  const rank = (a: StoreChoice, b: StoreChoice) => b.covered - a.covered || a.cost - b.cost
  const openNow = choices.filter((c) => c.openNow).sort(rank)
  const bestNow = openNow[0] ?? null

  // Il più conveniente "dopo": a parità di voci coperte il più economico; tra due uguali, il primo ad aprire.
  const later = [...choices].sort((a, b) => rank(a, b) || a.opening.day.localeCompare(b.opening.day) || a.opening.opensAt - b.opening.opensAt)
  const bestLater = later[0] ?? null

  const items: ItemPremium[] = []
  const unmatched: string[] = []
  if (bestNow && bestLater) {
    for (const e of list) {
      const n = prices.get(e.itemId)?.get(bestNow.store.chain_id!)
      const l = prices.get(e.itemId)?.get(bestLater.store.chain_id!)
      if (!n || !l) {
        unmatched.push(e.itemId)
        continue
      }
      const now$ = round2(n.realPerUnit * e.qty)
      const later$ = round2(l.realPerUnit * e.qty)
      items.push({ itemId: e.itemId, qty: e.qty, now: now$, later: later$, premium: round2(now$ - later$) })
    }
  } else {
    unmatched.push(...list.map((e) => e.itemId))
  }
  items.sort((a, b) => b.premium - a.premium)
  const strip = ({ openNow: _o, ...c }: StoreChoice & { openNow: boolean }): StoreChoice => c // eslint-disable-line @typescript-eslint/no-unused-vars
  return {
    closedDay: isClosedDay(now.day),
    openNow: openNow.map(strip),
    bestNow: bestNow && strip(bestNow),
    bestLater: bestLater && strip(bestLater),
    premium: round2(items.reduce((s, i) => s + i.premium, 0)),
    items,
    unmatched,
  }
}
