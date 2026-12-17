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

describe('memorySource coinquilini', () => {
  it('quote, flag shared e saldo', async () => {
    const ds = memorySource()
    const a = await ds.saveFlatmate({ name: 'Anna' })
    const r = await ds.saveReceipt({ chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 60 },
      [{ raw_name: 'OLJE', item_id: null, product_id: null, quantity: 1, unit_size: null, unit: null, line_total: 60, is_pant: false }])
    const [line] = (await ds.getReceipt(r.id))!.lines
    await ds.setLineShares(line.id, [{ flatmate_id: a.id, share: 0.5 }])
    expect((await ds.getReceipt(r.id))!.lines[0].shared).toBe(true)
    await ds.settleFlatmate(a.id, '2026-12-02')
    expect((await ds.listLineShares())[0].settled_at).toBe('2026-12-02')
    await ds.setLineShares(line.id, [])
    expect(await ds.listLineShares()).toEqual([])
  })
})

describe('memorySource pagamenti automatici (simula ingest_payment)', () => {
  it('con la chiave giusta entra; chiave sbagliata o revocata: rifiutato', async () => {
    const ds = memorySource()
    const chiave = await ds.createPaymentKey('iPhone')
    expect(chiave).toMatch(/^dsp_[0-9a-f]{64}$/)
    await ds.ingestPayment({ chiave, importo: '312,50 kr', esercente: 'REMA 1000', carta: 'Visa 1234 5678 9012' })
    const [p] = await ds.listPayments()
    expect(p).toMatchObject({ source: 'auto', amount_nok: 312.5, merchant: 'REMA 1000', card: 'Visa', status: 'new' })
    expect((await ds.listPaymentKeys())[0].last_used_at).not.toBeNull()
    await expect(ds.ingestPayment({ chiave: 'dsp_' + '1'.repeat(64), importo: '1', esercente: 'X' })).rejects.toThrow('rifiutato')
    await ds.revokePaymentKey((await ds.listPaymentKeys())[0].id)
    await expect(ds.ingestPayment({ chiave, importo: '1', esercente: 'X' })).rejects.toThrow('rifiutato')
    expect(await ds.listPayments()).toHaveLength(1)
  })

  it('doppio scatto: lo stesso minuto si ignora, entro 2 minuti diventa "possibile doppione"', async () => {
    const ds = memorySource()
    const chiave = await ds.createPaymentKey('iPhone')
    const t = new Date(Date.now() - 5 * 60_000)
    t.setSeconds(5)
    const body = { chiave, importo: '39 kr', esercente: 'Espresso House', quando: t.toISOString() }
    await ds.ingestPayment(body)
    await ds.ingestPayment({ ...body, quando: new Date(t.getTime() + 20_000).toISOString() })
    await ds.ingestPayment({ ...body, quando: new Date(t.getTime() + 90_000).toISOString() })
    const rows = (await ds.listPayments()).sort((a, b) => a.paid_at.localeCompare(b.paid_at))
    expect(rows.map((r) => [r.status, r.flag])).toEqual([['new', null], ['review', 'duplicate']])
  })

  it('importo in valuta: da sistemare, mai perso', async () => {
    const ds = memorySource()
    const chiave = await ds.createPaymentKey('iPhone')
    await ds.ingestPayment({ chiave, importo: '12,50 EUR', esercente: 'Ryanair' })
    expect((await ds.listPayments())[0]).toMatchObject({ amount_raw: '12,50 EUR', amount_nok: null, status: 'review', flag: 'amount' })
  })

  it('al massimo 3 chiavi attive; nel backup pagamenti e regole ma mai le chiavi', async () => {
    const ds = memorySource()
    const chiavi = [await ds.createPaymentKey('a'), await ds.createPaymentKey('b'), await ds.createPaymentKey('c')]
    await expect(ds.createPaymentKey('d')).rejects.toThrow(/3 chiavi/)
    await ds.ingestPayment({ chiave: chiavi[0], importo: '10 kr', esercente: 'AtB' })
    await ds.saveMerchantRule({ merchant_key: 'atb', category: 'trasporti', chain_id: null })
    const backup = await ds.exportAll()
    expect(backup.payments).toHaveLength(1)
    expect(backup.merchant_rules).toHaveLength(1)
    const text = JSON.stringify(backup)
    for (const k of chiavi) expect(text).not.toContain(k.slice(4))
    expect(Object.keys(backup).join(' ')).not.toMatch(/key|token|chiav/)
  })
})
