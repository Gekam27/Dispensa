// Prezzi base: dai prodotti Kassalapp a un prezzo per kg / l / pz per voce e catena,
// e tabella dei prezzi "veri" (scontrino che vince + bonus fedeltà) per i confronti.

import type { Chain, CurrentPrice, Item, LoyaltySetting, NewRow, Price, Product, Unit } from '../../data/types'
import { loyaltyPercent, realPrice, round2 } from '../money.ts'
import type { KassalProduct, KassalStorePrice } from './kassalapp.ts'

/** Converte un peso Kassalapp nell'unità della voce. null se non compatibile. */
export function toItemUnit(weight: number | null | undefined, weightUnit: string | null | undefined, unit: Unit): number | null {
  if (!weight || weight <= 0 || !weightUnit) return null
  const u = weightUnit.toLowerCase().trim()
  const factors: Record<Unit, Record<string, number>> = {
    kg: { kg: 1, g: 0.001 },
    l: { l: 1, dl: 0.1, cl: 0.01, ml: 0.001 },
    pz: { stk: 1, pz: 1, pcs: 1, pk: 1 },
  }
  const f = factors[unit][u]
  return f ? round3(weight * f) : null
}

/** Prezzo per unità della voce: lo ricava da prezzo e peso, o usa il prezzo unitario dell'API. */
export function unitPriceFor(p: KassalStorePrice, unit: Unit): number | null {
  const qty = toItemUnit(p.weight, p.weightUnit, unit)
  if (p.price != null && qty) return p.price / qty
  // Il prezzo unitario di Kassalapp è per kg o per l: vale solo se la dimensione coincide.
  if (p.unitPrice != null && unit !== 'pz' && p.weightUnit && toItemUnit(1, p.weightUnit, unit) != null) return p.unitPrice
  if (unit === 'pz' && p.price != null) return p.price
  return null
}

export interface ProductCandidate {
  ean: string
  name: string
  brand: string | null
  unit_size: number | null
  unit: Unit
}

/**
 * Sceglie dai risultati di ricerca i prodotti che rappresentano una voce: il nome deve
 * contenere un termine di ricerca e il peso deve essere compatibile con l'unità della voce.
 * Prima quelli presenti in più catene, che sono i più confrontabili.
 */
export function pickCandidates(item: Pick<Item, 'unit' | 'search_terms'>, results: KassalProduct[], max = 30): ProductCandidate[] {
  const terms = item.search_terms.map((t) => t.toLowerCase().trim()).filter(Boolean)
  const found = new Map<string, { c: ProductCandidate; n: number }>()
  for (const p of results) {
    if (!p.ean) continue
    const name = (p.name ?? '').toLowerCase()
    if (!terms.some((t) => name.includes(t))) continue
    const size = toItemUnit(p.weight, p.weight_unit, item.unit)
    if (item.unit !== 'pz' && size == null) continue
    const prev = found.get(p.ean)
    if (prev) prev.n++
    else found.set(p.ean, { n: 1, c: { ean: p.ean, name: p.name, brand: p.brand ?? null, unit_size: size, unit: item.unit } })
  }
  return [...found.values()].sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.c)
}

export type ApiPriceRow = NewRow<Price>

/**
 * Da prezzi per EAN e catena a un prezzo base per voce e catena: il prezzo al kg/l/pz più
 * basso tra i prodotti della voce in quella catena (la versione più economica, spesso la
 * marca del negozio). Se una voce ha prodotti scelti a mano (pinned), usa solo quelli.
 */
export function apiPricesFromBulk(
  items: Pick<Item, 'id' | 'unit'>[],
  products: Pick<Product, 'id' | 'item_id' | 'ean' | 'pinned'>[],
  storePrices: KassalStorePrice[],
  chains: Pick<Chain, 'id' | 'kassal_code'>[],
  today = new Date().toISOString().slice(0, 10),
): ApiPriceRow[] {
  const chainByCode = new Map(chains.flatMap((c) => (c.kassal_code ? [[c.kassal_code, c.id] as const] : [])))
  const byEan = groupBy(storePrices, (p) => p.ean)
  const productsByItem = groupBy(products.filter((p) => p.ean), (p) => p.item_id)

  const out: ApiPriceRow[] = []
  for (const item of items) {
    const all = productsByItem.get(item.id) ?? []
    const pinned = all.filter((p) => p.pinned)
    const best = new Map<string, ApiPriceRow>()
    for (const product of pinned.length ? pinned : all) {
      for (const sp of byEan.get(product.ean!) ?? []) {
        const chainId = chainByCode.get(sp.storeCode)
        const ppu = unitPriceFor(sp, item.unit)
        if (!chainId || ppu == null || ppu <= 0) continue
        const cur = best.get(chainId)
        if (cur && cur.price_per_unit <= round2(ppu)) continue
        best.set(chainId, {
          chain_id: chainId,
          item_id: item.id,
          product_id: product.id,
          price: round2(sp.price ?? ppu),
          price_per_unit: round2(ppu),
          source: 'api',
          observed_at: sp.checkedAt ?? today,
          receipt_line_id: null,
          ean: sp.ean,
          external_ref: null,
        })
      }
    }
    out.push(...best.values())
  }
  return out
}

export interface TablePrice {
  /** NOK per kg / l / pz com'è sullo scaffale. */
  pricePerUnit: number
  /** Dopo il bonus fedeltà della catena: il numero da confrontare. */
  realPerUnit: number
  source: CurrentPrice['source']
  observedAt: string
  /** Prezzo API più vecchio della soglia (Kassalapp non aggiorna Rema, Kiwi e Coop). */
  stale: boolean
  /** Bonus totale applicato (fedeltà + bonus di categoria), in %. */
  bonusPct: number
}

/** Bonus in più di una catena su una categoria (es. Kiwi Pluss 15% su frutta e verdura). */
export interface CategoryBonus {
  chainId: string
  categoryId: string
  percent: number
}

export interface PriceTableOptions {
  staleAfterDays?: number
  today?: string
  /** Sostituisce la % di un programma (es. Trumf al 3% nel giovedì Trippel-Trumf). */
  loyaltyOverride?: Partial<Record<LoyaltySetting['program'], number>>
  /** Categoria di ogni voce, serve per i bonus di categoria. */
  categoryOf?: Map<string, string | null>
  categoryBonuses?: CategoryBonus[]
}

/** voce → catena → prezzo. */
export type PriceTable = Map<string, Map<string, TablePrice>>

/**
 * Tabella prezzi da v_current_prices (che già fa vincere lo scontrino sull'API),
 * con il bonus fedeltà di ogni catena applicato.
 */
export function buildPriceTable(
  current: Pick<CurrentPrice, 'item_id' | 'chain_id' | 'price_per_unit' | 'source' | 'observed_at'>[],
  chains: Pick<Chain, 'id' | 'loyalty_program'>[],
  loyalty: LoyaltySetting[],
  opts: PriceTableOptions = {},
): PriceTable {
  const staleAfter = opts.staleAfterDays ?? 21
  const today = Date.parse(opts.today ?? new Date().toISOString().slice(0, 10))
  const chainById = new Map(chains.map((c) => [c.id, c]))
  const table: PriceTable = new Map()
  const program = (chainId: string) => chainById.get(chainId)?.loyalty_program
  for (const p of current) {
    const prog = program(p.chain_id)
    const override = prog ? opts.loyaltyOverride?.[prog] : undefined
    const category = opts.categoryOf?.get(p.item_id)
    const catBonus = category
      ? (opts.categoryBonuses ?? []).filter((b) => b.chainId === p.chain_id && b.categoryId === category).reduce((s, b) => s + b.percent, 0)
      : 0
    const pct = Math.min(100, (override ?? loyaltyPercent(chainById.get(p.chain_id), loyalty)) + catBonus)
    const ageDays = (today - Date.parse(p.observed_at)) / 86_400_000
    const row = table.get(p.item_id) ?? new Map<string, TablePrice>()
    row.set(p.chain_id, {
      pricePerUnit: p.price_per_unit,
      realPerUnit: realPrice(p.price_per_unit, pct),
      source: p.source,
      observedAt: p.observed_at,
      stale: p.source === 'api' && ageDays > staleAfter,
      bonusPct: pct,
    })
    table.set(p.item_id, row)
  }
  return table
}

/** Per ogni voce, la catena dove costa meno (prezzo vero). */
export function cheapestByItem(table: PriceTable): Map<string, { chainId: string } & TablePrice> {
  const out = new Map<string, { chainId: string } & TablePrice>()
  for (const [itemId, row] of table) {
    for (const [chainId, p] of row) {
      const cur = out.get(itemId)
      if (!cur || p.realPerUnit < cur.realPerUnit) out.set(itemId, { chainId, ...p })
    }
  }
  return out
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x])
  return m
}
