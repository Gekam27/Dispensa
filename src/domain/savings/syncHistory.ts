// Pezzi puri del cron (scripts/sync-prezzi.ts) per lo storico per prodotto e le confezioni cambiate.
import type { Chain, Item, Product, Unit } from '../../data/types'
import { unitPriceFor } from '../prices/baseline.ts'
import type { KassalHistoryPoint, KassalStorePrice } from '../prices/kassalapp.ts'
import { detectSizeChange } from './shrink.ts'

export interface HistoryRow {
  product_id: string
  chain_id: string
  day: string
  price: number
}

/**
 * Da storico giornaliero per EAN e negozio a punti di cambio prezzo per prodotto e catena
 * (il primo giorno di ogni prezzo). Così il database tiene poche righe per coppia.
 * Il primo punto della finestra di 90 giorni è solo l'inizio della finestra, non un cambio:
 * si salva solo al primo giro (firstRun) o per i prodotti nuovi (fullFor).
 * Con `allowed` ("prodotto|catena") tiene solo le coppie che interessano.
 */
export function historyRows(
  history: KassalHistoryPoint[],
  products: Pick<Product, 'id' | 'ean'>[],
  chains: Pick<Chain, 'id' | 'kassal_code'>[],
  opts: { firstRun?: boolean; fullFor?: Set<string>; allowed?: Set<string> } = {},
): HistoryRow[] {
  const chainByCode = new Map(chains.flatMap((c) => (c.kassal_code ? [[c.kassal_code, c.id] as const] : [])))
  const productsByEan = new Map<string, string[]>()
  for (const p of products) if (p.ean) productsByEan.set(p.ean, [...(productsByEan.get(p.ean) ?? []), p.id])
  const daily = new Map<string, Map<string, number>>()
  for (const h of history) {
    const chainId = chainByCode.get(h.storeCode)
    if (!chainId) continue
    for (const productId of productsByEan.get(h.ean) ?? []) {
      const pair = `${productId}|${chainId}`
      if (opts.allowed && !opts.allowed.has(pair)) continue
      const days = daily.get(pair) ?? new Map<string, number>()
      const cur = days.get(h.day)
      if (cur === undefined || h.price < cur) days.set(h.day, h.price)
      daily.set(pair, days)
    }
  }
  const out: HistoryRow[] = []
  for (const [pair, days] of daily) {
    const [productId, chainId] = pair.split('|')
    const points = [...days].sort((a, b) => a[0].localeCompare(b[0]))
    let prev: number | null = null
    points.forEach(([day, price], i) => {
      if (prev !== null && Math.abs(prev - price) < 0.005) return
      prev = price
      if (i === 0 && !opts.firstRun && !opts.fullFor?.has(productId)) return
      out.push({ product_id: productId, chain_id: chainId, day, price })
    })
  }
  return out
}

/**
 * Coppie prodotto|catena da seguire: per ogni voce e catena i `perChain` prodotti più
 * convenienti oggi, più i prodotti fissati a mano e quelli comprati (in ogni catena).
 */
export function relevantPairs(
  items: Pick<Item, 'id' | 'unit'>[],
  products: Pick<Product, 'id' | 'item_id' | 'ean' | 'pinned'>[],
  storePrices: KassalStorePrice[],
  chains: Pick<Chain, 'id' | 'kassal_code'>[],
  bought: Set<string> = new Set(),
  perChain = 5,
): Set<string> {
  const chainByCode = new Map(chains.flatMap((c) => (c.kassal_code ? [[c.kassal_code, c.id] as const] : [])))
  const unitByItem = new Map(items.map((i) => [i.id, i.unit]))
  const byEan = new Map<string, KassalStorePrice[]>()
  for (const sp of storePrices) byEan.set(sp.ean, [...(byEan.get(sp.ean) ?? []), sp])
  const ranked = new Map<string, { pair: string; ppu: number }[]>()
  const out = new Set<string>()
  for (const p of products) {
    const unit = unitByItem.get(p.item_id)
    if (!p.ean || !unit) continue
    for (const sp of byEan.get(p.ean) ?? []) {
      const chainId = chainByCode.get(sp.storeCode)
      if (!chainId) continue
      const pair = `${p.id}|${chainId}`
      if (p.pinned || bought.has(p.id)) out.add(pair)
      const ppu = unitPriceFor(sp, unit)
      if (ppu == null) continue
      const k = `${p.item_id}|${chainId}`
      ranked.set(k, [...(ranked.get(k) ?? []), { pair, ppu }])
    }
  }
  for (const list of ranked.values()) list.sort((a, b) => a.ppu - b.ppu).slice(0, perChain).forEach((x) => out.add(x.pair))
  return out
}

export interface SizeChangeRow {
  product_id: string
  old_size: number
  new_size: number
  unit: Unit | null
  price_before: number | null
  price_after: number | null
  detected_at: string
}

/** Prodotti il cui contenuto (peso/volume da Kassalapp) non è più quello salvato. */
export function sizeChangeRows(
  products: Pick<Product, 'id' | 'ean' | 'unit_size' | 'unit'>[],
  storePrices: KassalStorePrice[],
  history: KassalHistoryPoint[],
  toItemUnit: (w: number | null, wu: string | null, unit: Unit) => number | null,
  today = new Date().toISOString().slice(0, 10),
): SizeChangeRow[] {
  const out: SizeChangeRow[] = []
  for (const p of products) {
    if (!p.ean || !p.unit || !p.unit_size) continue
    const sp = storePrices.filter((s) => s.ean === p.ean)
    const withWeight = sp.find((s) => s.weight != null)
    if (!withWeight) continue
    const fresh = toItemUnit(withWeight.weight, withWeight.weightUnit, p.unit)
    const ch = detectSizeChange(p.unit_size, fresh)
    if (!ch || Math.abs(ch.old_size - ch.new_size) / ch.old_size < 0.02) continue
    const now = sp.filter((s) => s.price != null).sort((a, b) => a.price! - b.price!)[0]
    const past = history
      .filter((h) => h.ean === p.ean && (!now || h.storeCode === now.storeCode))
      .sort((a, b) => a.day.localeCompare(b.day))[0]
    out.push({
      product_id: p.id, ...ch, unit: p.unit, price_before: past?.price ?? null, price_after: now?.price ?? null, detected_at: today,
    })
  }
  return out
}
