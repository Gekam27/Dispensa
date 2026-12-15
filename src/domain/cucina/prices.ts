import type { Chain, Item, LoyaltySetting, Price } from '../../data/types'
import { loyaltyPercent, realPrice } from '../money'
import { INGREDIENTS, type Ingredient } from './catalog'

const DAY = 86_400_000

/** "Olio d'oliva" → "olio d oliva": minuscole, senza accenti italiani (le lettere norvegesi restano). */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const words = (s: string) => new Set(norm(s).split(' ').filter(Boolean))

/**
 * Collega gli ingredienti del catalogo alle voci dell'utente.
 * Prima i collegamenti sicuri (nome uguale a un alias, o un termine norvegese già nei search_terms),
 * poi, con le voci rimaste libere, quelli per parola ("Petto di pollo" → pollo).
 */
export function matchIngredients(items: Pick<Item, 'id' | 'name' | 'search_terms' | 'archived'>[], catalog: Ingredient[] = INGREDIENTS) {
  const live = items.filter((it) => !it.archived)
  const out = new Map<string, string>() // ingrediente → voce
  const used = new Set<string>()
  for (const ing of catalog) {
    const aliases = new Set(ing.aliases.map(norm))
    const nor = new Set(ing.nor.map(norm))
    const exact = live.find((it) => !used.has(it.id) && (aliases.has(norm(it.name)) || it.search_terms.some((t) => nor.has(norm(t)))))
    if (exact) {
      out.set(ing.id, exact.id)
      used.add(exact.id)
    }
  }
  for (const ing of catalog) {
    if (out.has(ing.id)) continue
    let best: { id: string; len: number } | null = null
    for (const it of live) {
      if (used.has(it.id)) continue
      const w = words(it.name)
      for (const a of ing.aliases) {
        const aw = [...words(a)]
        if (aw.length && aw.every((x) => w.has(x)) && (!best || a.length > best.len)) best = { id: it.id, len: a.length }
      }
    }
    if (best) {
      out.set(ing.id, best.id)
      used.add(best.id)
    }
  }
  return out
}

export interface BestPrice {
  chainId: string
  /** kr per unità, già meno il bonus fedeltà. */
  perUnit: number
  observedAt: string
}

export type LoyaltyByChain = Map<string, number>

export function loyaltyByChain(chains: Pick<Chain, 'id' | 'loyalty_program'>[], loyalty: LoyaltySetting[]): LoyaltyByChain {
  return new Map(chains.map((c) => [c.id, loyaltyPercent(c, loyalty)]))
}

type Obs = Pick<Price, 'chain_id' | 'price_per_unit' | 'source' | 'observed_at'>

/**
 * Il prezzo più basso a una certa data: per ogni catena l'ultima osservazione (lo scontrino vince a parità di giorno)
 * non più vecchia di maxAgeDays, poi la catena più economica.
 */
export function bestPriceAt(history: Obs[], date: string, loyalty: LoyaltyByChain, maxAgeDays = 21): BestPrice | null {
  const at = Date.parse(date)
  const latest = new Map<string, Obs>()
  for (const p of history) {
    const t = Date.parse(p.observed_at)
    if (t > at || at - t > maxAgeDays * DAY) continue
    const cur = latest.get(p.chain_id)
    if (!cur || p.observed_at > cur.observed_at || (p.observed_at === cur.observed_at && p.source === 'receipt')) latest.set(p.chain_id, p)
  }
  let best: BestPrice | null = null
  for (const [chainId, p] of latest) {
    const perUnit = realPrice(p.price_per_unit, loyalty.get(chainId) ?? 0)
    if (!best || perUnit < best.perUnit) best = { chainId, perUnit, observedAt: p.observed_at }
  }
  return best
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export interface ItemPriceStats {
  now: BestPrice
  /** Prezzo "normale": mediana del prezzo migliore settimana per settimana, tra 90 e 14 giorni fa. */
  usual: number | null
  /** Quanto è sceso rispetto al normale (0.12 = −12 %). Negativo se è salito. */
  drop: number | null
}

/** Prezzo di oggi contro il prezzo normale degli ultimi mesi. */
export function priceStats(history: Obs[], today: string, loyalty: LoyaltyByChain): ItemPriceStats | null {
  const now = bestPriceAt(history, today, loyalty)
  if (!now) return null
  // Il normale è il prezzo migliore di ogni settimana tra 90 e 14 giorni fa: così si confronta il migliore con il migliore.
  const t = Date.parse(today)
  const ref: number[] = []
  for (let ago = 14; ago <= 90; ago += 7) {
    const b = bestPriceAt(history, new Date(t - ago * DAY).toISOString().slice(0, 10), loyalty)
    if (b) ref.push(b.perUnit)
  }
  const usual = ref.length >= 3 ? median(ref) : null
  return { now, usual, drop: usual ? 1 - now.perUnit / usual : null }
}

/** Prezzo di un ingrediente per i calcoli: vero se c'è, altrimenti la stima del catalogo. */
export interface IngredientPrice {
  ingredient: Ingredient
  itemId: string | null
  perUnit: number
  estimated: boolean
  chainId: string | null
  drop: number | null
}

export function ingredientPrices(match: Map<string, string>, stats: Map<string, ItemPriceStats | null>, catalog: Ingredient[] = INGREDIENTS) {
  const out = new Map<string, IngredientPrice>()
  for (const ing of catalog) {
    const itemId = match.get(ing.id) ?? null
    const s = itemId ? stats.get(itemId) : null
    out.set(ing.id, s
      ? { ingredient: ing, itemId, perUnit: s.now.perUnit, estimated: false, chainId: s.now.chainId, drop: s.drop }
      : { ingredient: ing, itemId, perUnit: ing.est, estimated: true, chainId: null, drop: null })
  }
  return out
}
