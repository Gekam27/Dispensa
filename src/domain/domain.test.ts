import { describe, expect, it } from 'vitest'
import { rawKey } from './normalize'
import { parseSize, pricePerUnit } from './units'
import { loyaltyPercent, realPrice, receiptSpend } from './money'
import { pricesFromReceipt } from './receiptPrices'

describe('rawKey', () => {
  it('rende uguali le varianti della stessa riga', () => {
    expect(rawKey('  Kjøttdeig 400g *')).toBe(rawKey('KJØTTDEIG   400G'))
    expect(rawKey('Kjøttdeig 400g')).toBe('KJØTTDEIG 400G')
  })
})

describe('unità', () => {
  it('legge i formati', () => {
    expect(parseSize('KJØTTDEIG 400G')).toEqual({ size: 0.4, unit: 'kg' })
    expect(parseSize('MELK 1,5L')).toEqual({ size: 1.5, unit: 'l' })
    expect(parseSize('PEPSI MAX 6X0,33L')).toEqual({ size: 1.98, unit: 'l' })
    expect(parseSize('BANANER')).toBeNull()
  })
  it('calcola il prezzo per kg', () => {
    expect(pricePerUnit(50, 1, 0.4)).toBe(125)
    expect(pricePerUnit(30, 1.5, null)).toBe(20)
    expect(pricePerUnit(10, 0, 1)).toBeNull()
  })
})

describe('soldi', () => {
  it('applica il bonus fedeltà della catena', () => {
    const loyalty = [{ user_id: 'u', program: 'trumf' as const, percent: 2 }]
    expect(loyaltyPercent({ loyalty_program: 'trumf' }, loyalty)).toBe(2)
    expect(loyaltyPercent({ loyalty_program: null }, loyalty)).toBe(0)
    expect(realPrice(100, 2)).toBe(98)
  })
  it('toglie il pant dalla spesa', () => {
    const lines = [{ line_total: 100, is_pant: false }, { line_total: 6, is_pant: true }]
    expect(receiptSpend(lines, 0)).toBe(100)
    expect(receiptSpend(lines, 0, 'ignore')).toBe(106)
  })
})

describe('pricesFromReceipt', () => {
  it('crea un prezzo per riga abbinata, salta pant e righe senza voce', () => {
    const out = pricesFromReceipt({ chain_id: 'rema', purchased_at: '2026-12-15T10:00:00Z' }, [
      { id: '1', item_id: 'macinato', product_id: null, quantity: 2, unit_size: 0.4, line_total: 100, is_pant: false },
      { id: '2', item_id: null, product_id: null, quantity: 1, unit_size: null, line_total: 20, is_pant: false },
      { id: '3', item_id: 'x', product_id: null, quantity: 1, unit_size: null, line_total: 3, is_pant: true },
    ])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ price: 50, price_per_unit: 125, source: 'receipt', observed_at: '2026-12-15' })
  })
})

describe('formatNOK e inkOn', () => {
  it('scrive in kr come il resto dell’app', async () => {
    const { formatNOK } = await import('./money')
    expect(formatNOK(12.5)).toBe('12,50 kr')
  })
  it('sceglie testo scuro sui colori chiari delle catene e bianco su quelli scuri', async () => {
    const { inkOn } = await import('./money')
    expect(inkOn('#7ab929')).toBe('#1d2420') // Kiwi
    expect(inkOn('#f5c400')).toBe('#1d2420') // giallo
    expect(inkOn('#0b3a8c')).toBe('#fff') // blu scuro
    expect(inkOn(undefined)).toBe('#fff')
  })
})
