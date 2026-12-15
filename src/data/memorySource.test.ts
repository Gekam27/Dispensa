import { describe, expect, it } from 'vitest'
import { memorySource } from './memorySource'

describe('memorySource', () => {
  it('scontrino confermato → prezzi; lo scontrino vince sull\'API', async () => {
    const ds = memorySource()
    const riso = await ds.saveItem({ name: 'Riso', category_id: 'pasta-riso', unit: 'kg', search_terms: [], archived: false })
    await ds.addApiPrices([{ chain_id: 'kiwi', item_id: riso.id, product_id: null, price: 30, price_per_unit: 30, source: 'api',
      observed_at: '2026-12-15', receipt_line_id: null, ean: '7090', external_ref: null }])
    await ds.saveReceipt({ chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 40},
      [{ raw_name: 'RIS 1KG', item_id: riso.id, product_id: null, quantity: 1, unit_size: 1, unit: 'kg', line_total: 40, is_pant: false }])
    const [p] = await ds.listCurrentPrices(riso.id)
    expect(p).toMatchObject({ source: 'receipt', price_per_unit: 40 })
  })

  it('ricorda gli abbinamenti per catena', async () => {
    const ds = memorySource()
    await ds.saveMapping({ chain_id: 'rema', raw_key: 'KJØTTDEIG 400G', item_id: 'm', product_id: null, unit_size: 0.4, unit: 'kg' })
    await ds.saveMapping({ chain_id: 'rema', raw_key: 'KJØTTDEIG 400G', item_id: 'm', product_id: null, unit_size: 0.4, unit: 'kg' })
    expect((await ds.findMapping('rema', 'KJØTTDEIG 400G'))?.times_used).toBe(2)
    expect(await ds.findMapping('kiwi', 'KJØTTDEIG 400G')).toBeNull()
  })
})
