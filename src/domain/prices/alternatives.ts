import type { Chain, CurrentPrice, LoyaltySetting, Product } from '../../data/types'
import { loyaltyPercent, realPrice } from '../money.ts'

// Marche del distributore in Norvegia (lista prudente: meglio non segnarne una che segnarla male).
const STORE_BRANDS: { re: RegExp; owner: string }[] = [
  { re: /\bfirst price\b/i, owner: 'NorgesGruppen' },
  { re: /\beldorado\b/i, owner: 'NorgesGruppen' },
  { re: /\bfolkets\b/i, owner: 'NorgesGruppen' },
  { re: /\bunil\b/i, owner: 'NorgesGruppen' },
  { re: /\bjacobs utvalgte\b/i, owner: 'NorgesGruppen' },
  { re: /\bpalmin\b/i, owner: 'NorgesGruppen' },
  { re: /\brema 1000\b/i, owner: 'Rema 1000' },
  { re: /\bprima\b/i, owner: 'Rema 1000' },
  { re: /\bcoop\b/i, owner: 'Coop' },
  { re: /\bx-?tra\b/i, owner: 'Coop' },
  { re: /\bänglamark\b/i, owner: 'Coop' },
  { re: /\bsmart\b/i, owner: 'Coop' },
]

/** È una marca del distributore? Guarda la marca, e se manca il nome del prodotto. */
export function isStoreBrand(brand: string | null | undefined, name?: string | null): boolean {
  const text = brand?.trim() || name || ''
  return STORE_BRANDS.some((b) => b.re.test(text))
}

export interface ProductPrice extends Omit<CurrentPrice, 'product_id'> {
  product_id: string
}

export interface Alternative {
  itemId: string
  product: Pick<Product, 'id' | 'name' | 'brand' | 'is_store_brand'>
  chainId: string
  /** Prezzo vero al kg/l/pz dell'alternativa (meno bonus fedeltà). */
  unitPrice: number
  /** Quello che paghi di solito: il tuo ultimo prezzo da scontrino (meno bonus). */
  myUnitPrice: number
  myChainId: string
  savingPct: number
}

/**
 * Per ogni voce che compri, il prodotto più economico della stessa voce (altra marca o altra catena)
 * se costa almeno `minPct`% in meno di quello che paghi di solito.
 */
export function cheaperAlternatives(
  myPrices: CurrentPrice[],
  productPrices: ProductPrice[],
  products: Pick<Product, 'id' | 'item_id' | 'name' | 'brand' | 'is_store_brand'>[],
  chains: Chain[],
  loyalty: LoyaltySetting[],
  minPct = 10,
): Alternative[] {
  const chainById = new Map(chains.map((c) => [c.id, c]))
  const real = (p: { chain_id: string; price_per_unit: number }) => realPrice(p.price_per_unit, loyaltyPercent(chainById.get(p.chain_id), loyalty))
  const productById = new Map(products.map((p) => [p.id, p]))

  // Il mio riferimento per voce: lo scontrino più recente, in qualunque catena.
  const mine = new Map<string, CurrentPrice>()
  for (const p of myPrices) {
    if (p.source !== 'receipt') continue
    const cur = mine.get(p.item_id)
    if (!cur || p.observed_at > cur.observed_at) mine.set(p.item_id, p)
  }

  const out: Alternative[] = []
  for (const [itemId, ref] of mine) {
    const myUnit = real(ref)
    let best: Alternative | null = null
    for (const pp of productPrices) {
      if (pp.item_id !== itemId || pp.product_id === ref.product_id) continue
      const product = productById.get(pp.product_id)
      if (!product) continue
      const unitPrice = real(pp)
      if (!(unitPrice > 0) || (best && unitPrice >= best.unitPrice)) continue
      best = {
        itemId, product, chainId: pp.chain_id, unitPrice, myUnitPrice: myUnit, myChainId: ref.chain_id,
        savingPct: Math.round((1 - unitPrice / myUnit) * 100),
      }
    }
    if (best && best.savingPct >= minPct) out.push(best)
  }
  return out.sort((a, b) => b.savingPct - a.savingPct)
}
