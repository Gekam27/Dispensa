/// <reference types="vite/client" />
// Prezzi base: un file nella repo (src/domain/prices/base/prezzi-base.md) con prezzi anonimi
// (voce, catena, prezzo per unità, solo il mese). Riempiono i buchi: dove non c'è un tuo prezzo
// (scontrino) né un prezzo Kassalapp recente, si usa il prezzo base. I tuoi scontrini vincono sempre.
//
// Rigenerarlo da un "Esporta prezzi" (o da un resoconto dei vecchi scontrini):
//   node --experimental-strip-types --no-warnings scripts/prezzi-base.ts prezzi-esportati.md
// Lo script toglie nomi sugli scontrini, giorni, confezioni, note e negozi che non sono catene.

import type { CurrentPrice, Item, Unit } from '../../data/types'
import { comparablePrice, parsePriceReport, PRICE_EXPORT_COLUMNS, voceFor } from './priceHistory.ts'
import { UNKNOWN_CHAIN } from '../../modules/receipts/engine/chains.ts'
import { CHAINS } from '../../data/seed.ts'

export interface BasePrice {
  voce: string
  unit: Unit
  category: string
  chainId: string
  perUnit: number
  /** AAAA-MM-01 */
  month: string
}

/** Legge un file nel formato del resoconto e tiene, per voce e catena, il prezzo più recente. */
export function parseBasePrices(md: string): BasePrice[] {
  const best = new Map<string, BasePrice>()
  for (const row of parsePriceReport(md).rows) {
    if (row.chainId === UNKNOWN_CHAIN) continue
    const voce = voceFor(row)
    const p = comparablePrice(row, voce)
    if (!p || !(p.perUnit > 0)) continue
    const month = `${row.date.slice(0, 7)}-01`
    const key = `${voce.name.toLowerCase()}|${row.chainId}`
    const cur = best.get(key)
    // Più recente vince; nello stesso mese il più economico (come l'importazione).
    if (cur && (cur.month > month || (cur.month === month && cur.perUnit <= p.perUnit))) continue
    best.set(key, { voce: voce.name, unit: voce.unit, category: voce.category_id, chainId: row.chainId, perUnit: Math.round(p.perUnit * 100) / 100, month })
  }
  return [...best.values()]
}

/** Il file dei prezzi base: niente nomi sugli scontrini, niente giorni, niente negozi, niente note. */
export function baseMarkdown(prices: BasePrice[]): string {
  const kr = (n: number) => n.toFixed(2).replace('.', ',')
  const order = (id: string) => CHAINS.find((c) => c.id === id)?.sort ?? 999
  const chains = [...new Set(prices.map((p) => p.chainId))].sort((a, b) => order(a) - order(b))
  const parts = [
    '# Prezzi base di Dispensa',
    '',
    'Prezzi anonimi per voce e catena (solo il mese). Riempiono i buchi dove non hai ancora un tuo scontrino.',
    'Rigenerato con scripts/prezzi-base.ts da un "Esporta prezzi": non scriverlo a mano.',
  ]
  for (const id of chains) {
    const rows = prices.filter((p) => p.chainId === id).sort((a, b) => a.voce.localeCompare(b.voce, 'it'))
    parts.push('', `## ${CHAINS.find((c) => c.id === id)?.name ?? id}`, '', PRICE_EXPORT_COLUMNS,
      ...rows.map((p) => `| ${p.voce} |  | ${kr(p.perUnit)} kr/${p.unit} |  | ${p.month.slice(5, 7)}/${p.month.slice(0, 4)} | categoria: ${p.category} |`))
  }
  return parts.join('\n') + '\n'
}

type Current = Pick<CurrentPrice, 'item_id' | 'chain_id' | 'price' | 'price_per_unit' | 'source' | 'observed_at'> & Partial<CurrentPrice>

/**
 * Aggiunge i prezzi base (fonte 'base') alle voci dell'utente con lo stesso nome e la stessa unità,
 * solo dove manca un suo scontrino e il prezzo Kassalapp manca o è vecchio.
 */
export function mergeBasePrices<T extends Current>(
  current: T[],
  items: Pick<Item, 'id' | 'user_id' | 'name' | 'unit'>[],
  base: BasePrice[],
  opts: { itemId?: string; today?: string; staleAfterDays?: number } = {},
): (T | CurrentPrice)[] {
  if (!base.length) return current
  const today = Date.parse(opts.today ?? new Date().toISOString().slice(0, 10))
  const staleAfter = opts.staleAfterDays ?? 21
  const byName = new Map(items.filter((i) => !opts.itemId || i.id === opts.itemId).map((i) => [i.name.toLowerCase(), i]))
  const out: (T | CurrentPrice)[] = [...current]
  const at = new Map(current.map((p, i) => [`${p.item_id}|${p.chain_id}`, i]))
  for (const b of base) {
    const item = byName.get(b.voce.toLowerCase())
    if (!item || item.unit !== b.unit) continue
    const k = `${item.id}|${b.chainId}`
    const i = at.get(k)
    const have = i == null ? null : out[i]
    if (have && (have.source === 'receipt' || (today - Date.parse(have.observed_at)) / 86_400_000 <= staleAfter)) continue
    const row: CurrentPrice = {
      user_id: item.user_id, item_id: item.id, chain_id: b.chainId, product_id: null,
      price: b.perUnit, price_per_unit: b.perUnit, source: 'base', observed_at: b.month,
    }
    if (i == null) { at.set(k, out.length); out.push(row) } else out[i] = row
  }
  return out
}

let cached: Promise<BasePrice[]> | null = null

/** Il file della repo, caricato solo quando serve. */
export function loadBasePrices(): Promise<BasePrice[]> {
  cached ??= import('./base/prezzi-base.md?raw').then((m) => parseBasePrices(m.default)).catch(() => [])
  return cached
}
