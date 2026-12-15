import { describe, expect, it } from 'vitest'
import { CHAINS } from '../../data/seed'
import type { CurrentPrice } from '../../data/types'
import { cheaperAlternatives, isStoreBrand } from './alternatives'

const cp = (o: Partial<CurrentPrice>): CurrentPrice => ({
  user_id: 'u', item_id: 'riso', chain_id: 'kiwi', product_id: null, price: 0, price_per_unit: 0, source: 'receipt', observed_at: '2026-12-01', ...o,
})

describe('alternative più economiche', () => {
  it('riconosce le marche del distributore', () => {
    expect(isStoreBrand('First Price')).toBe(true)
    expect(isStoreBrand('Xtra')).toBe(true)
    expect(isStoreBrand(null, 'REMA 1000 Jasminris 1kg')).toBe(true)
    expect(isStoreBrand('Toro')).toBe(false)
  })

  it('propone il prodotto più economico della stessa voce, sopra la soglia', () => {
    const products = [
      { id: 'fp', item_id: 'riso', name: 'First Price Jasminris 1kg', brand: 'First Price', is_store_brand: true },
      { id: 'tr', item_id: 'riso', name: 'Toro Jasminris 1kg', brand: 'Toro', is_store_brand: false },
    ]
    const alts = cheaperAlternatives(
      [cp({ price_per_unit: 40 })],
      [
        { ...cp({ chain_id: 'kiwi', price_per_unit: 25, source: 'api' }), product_id: 'fp' },
        { ...cp({ chain_id: 'meny', price_per_unit: 38, source: 'api' }), product_id: 'tr' },
      ],
      products, CHAINS, [],
    )
    expect(alts).toHaveLength(1)
    expect(alts[0]).toMatchObject({ product: { id: 'fp' }, chainId: 'kiwi', savingPct: 38 })
  })

  it('niente proposta se il risparmio è piccolo', () => {
    const alts = cheaperAlternatives([cp({ price_per_unit: 40 })],
      [{ ...cp({ price_per_unit: 38, source: 'api' }), product_id: 'x' }],
      [{ id: 'x', item_id: 'riso', name: 'X', brand: null, is_store_brand: false }], CHAINS, [])
    expect(alts).toEqual([])
  })
})
