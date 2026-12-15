import { describe, expect, it } from 'vitest'
import { KassalClient, parseBulkEntry, type KassalStorePrice } from './kassalapp'
import { apiPricesFromBulk, buildPriceTable, cheapestByItem, pickCandidates, toItemUnit } from './baseline'
import { planShopping } from './shoppingPlan'
import type { CurrentPrice } from '../../data/types'

const chains = [
  { id: 'rema', kassal_code: 'REMA_1000', loyalty_program: 'ae' as const },
  { id: 'kiwi', kassal_code: 'KIWI', loyalty_program: 'trumf' as const },
  { id: 'bunnpris', kassal_code: 'BUNNPRIS', loyalty_program: null },
]

const sp = (ean: string, storeCode: string, price: number, weight: number, weightUnit: string, checkedAt = '2026-12-14'): KassalStorePrice => ({
  ean, name: '', storeCode, price, unitPrice: null, weight, weightUnit, checkedAt,
})

describe('Kassalapp', () => {
  it('legge prices-bulk con forme diverse dei campi', () => {
    const rows = parseBulkEntry({
      ean: '123',
      name: 'Kjøttdeig 400g',
      weight: 400,
      weight_unit: 'g',
      stores: [
        { store: { code: 'KIWI' }, current_price: 39.9, last_checked: '2026-12-14T09:00:00Z' },
        { code: 'REMA_1000', current_price: { price: 42, unit_price: 105, date: '2026-10-01' } },
        { price: 10 },
      ],
    })
    expect(rows.map((r) => [r.storeCode, r.price, r.checkedAt])).toEqual([
      ['KIWI', 39.9, '2026-12-14'],
      ['REMA_1000', 42, '2026-10-01'],
    ])
    expect(parseBulkEntry(null)).toEqual([])
  })

  it('spezza gli EAN in blocchi da 100 e rispetta il tetto di chiamate', async () => {
    const sizes: number[] = []
    const auth: string[] = []
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      sizes.push(JSON.parse(String(init.body)).eans.length)
      auth.push((init.headers as Record<string, string>).Authorization)
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as unknown as typeof fetch
    const c = new KassalClient({ apiKey: 'k', fetchImpl: fakeFetch, minIntervalMs: 0, maxCallsPerRun: 2 })
    await c.bulkPrices(Array.from({ length: 150 }, (_, i) => String(i)))
    expect(sizes).toEqual([100, 50])
    expect(auth[0]).toBe('Bearer k')
    await expect(c.bulkPrices(['1'])).rejects.toThrow(/tetto/)
  })
})

describe('prezzi base', () => {
  it('converte le unità', () => {
    expect(toItemUnit(400, 'g', 'kg')).toBe(0.4)
    expect(toItemUnit(500, 'ml', 'l')).toBe(0.5)
    expect(toItemUnit(400, 'g', 'l')).toBeNull()
  })

  it('sceglie i prodotti candidati per nome e unità', () => {
    const c = pickCandidates({ unit: 'kg', search_terms: ['kjøttdeig'] }, [
      { id: 1, name: 'Kjøttdeig av storfe 400g', ean: 'A', weight: 400, weight_unit: 'g' },
      { id: 2, name: 'Kjøttdeig 14%', ean: 'A', weight: 400, weight_unit: 'g' },
      { id: 3, name: 'First Price Kjøttdeig', ean: 'B', weight: 1, weight_unit: 'kg' },
      { id: 4, name: 'Taco krydder', ean: 'C', weight: 40, weight_unit: 'g' },
      { id: 5, name: 'Kjøttdeig senza peso', ean: 'D' },
    ])
    expect(c.map((x) => [x.ean, x.unit_size])).toEqual([['A', 0.4], ['B', 1]])
  })

  it('prende la versione più economica al kg per catena, e solo i prodotti fissati se ce ne sono', () => {
    const items = [{ id: 'mac', unit: 'kg' as const }]
    const prices = [
      sp('A', 'KIWI', 40, 400, 'g'),
      sp('B', 'KIWI', 90, 1, 'kg'),
      sp('A', 'REMA_1000', 44, 400, 'g', '2026-09-01'),
      sp('A', 'ODA_NO', 30, 400, 'g'),
    ]
    const products = [
      { id: 'pA', item_id: 'mac', ean: 'A', pinned: false },
      { id: 'pB', item_id: 'mac', ean: 'B', pinned: false },
    ]
    const rows = apiPricesFromBulk(items, products, prices, chains, '2026-12-15')
    expect(rows.map((r) => [r.chain_id, r.price_per_unit, r.product_id, r.observed_at])).toEqual([
      ['kiwi', 90, 'pB', '2026-12-14'],
      ['rema', 110, 'pA', '2026-09-01'],
    ])
    const pinned = apiPricesFromBulk(items, [{ ...products[0], pinned: true }, products[1]], prices, chains)
    expect(pinned.find((r) => r.chain_id === 'kiwi')?.price_per_unit).toBe(100)
  })

  it('applica il bonus fedeltà e segna i prezzi API vecchi', () => {
    const current: CurrentPrice[] = [
      { user_id: 'u', item_id: 'mac', chain_id: 'kiwi', product_id: null, price: 97, price_per_unit: 97, source: 'receipt', observed_at: '2026-11-01' },
      { user_id: 'u', item_id: 'mac', chain_id: 'rema', product_id: null, price: 95, price_per_unit: 95, source: 'api', observed_at: '2026-09-01' },
    ]
    const t = buildPriceTable(current, chains, [{ user_id: 'u', program: 'trumf', percent: 2 }], { today: '2026-12-15' })
    expect(t.get('mac')?.get('kiwi')).toMatchObject({ realPerUnit: 95.06, stale: false, source: 'receipt' })
    expect(t.get('mac')?.get('rema')?.stale).toBe(true)
    expect(cheapestByItem(t).get('mac')?.chainId).toBe('rema')
  })
})

function table(rows: [string, string, number][]) {
  return buildPriceTable(
    rows.map(([item_id, chain_id, ppu]) => ({ item_id, chain_id, price_per_unit: ppu, source: 'api' as const, observed_at: '2026-12-14' })),
    chains,
    [],
    { today: '2026-12-15' },
  )
}

describe('lista divisa per catena', () => {
  const list = [
    { itemId: 'mac', qty: 1 },
    { itemId: 'latte', qty: 2 },
  ]
  const prices = table([
    ['mac', 'kiwi', 100],
    ['mac', 'rema', 120],
    ['latte', 'kiwi', 25],
    ['latte', 'rema', 20],
  ])
  const chainIds = ['rema', 'kiwi', 'bunnpris']

  it('resta in un negozio se il risparmio è sotto la soglia', () => {
    // Solo Kiwi 150, Kiwi + Rema 140: risparmio 10.
    const r = planShopping(list, prices, { minSavingPerExtraStore: 30, chainIds })
    expect(r.recommended.stores.map((s) => s.chainId)).toEqual(['kiwi'])
    expect(r.recommended.total).toBe(150)
    expect(r.reason).toContain('solo 10,00 kr')
  })

  it('aggiunge il secondo negozio se conviene abbastanza', () => {
    const r = planShopping(list, prices, { minSavingPerExtraStore: 5, chainIds })
    expect(r.recommended.stores).toHaveLength(2)
    expect(r.recommended.total).toBe(140)
    expect(r.savingsVsSingle).toBe(10)
  })

  it('esclude le voci senza prezzo e stima quelle mancanti in una catena', () => {
    const p = table([
      ['mac', 'kiwi', 100],
      ['mac', 'rema', 120],
      ['latte', 'rema', 20],
    ])
    const r = planShopping([...list.slice(0, 1), { itemId: 'latte', qty: 1 }, { itemId: 'zafferano', qty: 1 }], p, {
      minSavingPerExtraStore: 1000,
      chainIds: ['kiwi', 'rema'],
    })
    expect(r.unpriced).toEqual(['zafferano'])
    expect(r.recommended.stores[0].chainId).toBe('kiwi')
    expect(r.recommended.estimatedLines).toBe(1)
  })

  it('lista vuota: nessun piano', () => {
    const r = planShopping([], prices, { minSavingPerExtraStore: 30, chainIds })
    expect(r.recommended.stores).toEqual([])
  })
})
