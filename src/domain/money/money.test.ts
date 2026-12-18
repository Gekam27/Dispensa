import { describe, expect, it } from 'vitest'
import type { Payment, Receipt } from '../../data/types'
import { parseAmount } from './amount'
import { AMOUNT_CASES } from './amountCases'
import { classifyMerchant, classifyPayment, ruleFromCorrection } from './classify'
import { planMatches, paymentCandidates } from './match'
import { normalizeMerchant } from './merchant'
import { monthRange, monthTotals, needsAttention } from './totals'

const pay = (o: Partial<Payment>): Payment => ({
  id: crypto.randomUUID(), user_id: 'u', source: 'auto', amount_raw: null, amount_nok: 100, merchant: 'X', card: null,
  paid_at: '2026-12-10T12:00:00Z', category: null, chain_id: null, status: 'new', flag: null, note: null, receipt_id: null,
  token_id: null, dedupe_key: null, created_at: '2026-12-10T12:00:00Z', kind: 'expense', ...o,
})
const rec = (o: Partial<Receipt>): Receipt => ({
  id: crypto.randomUUID(), user_id: 'u', chain_id: 'rema', purchased_at: '2026-12-10T11:58:00Z', total: 100, pant: 0,
  status: 'confirmed', photo_path: null, ocr_text: null, source: 'scan', note: null, created_at: '2026-12-10T12:00:00Z', ...o,
})

describe('parseAmount', () => {
  it.each(AMOUNT_CASES)('%j → %s', (raw, nok) => {
    expect(parseAmount(raw).nok).toBe(nok)
  })
  it('valuta estera: importo letto ma niente corone', () => {
    expect(parseAmount('€ 12,50')).toEqual({ amount: 12.5, currency: 'EUR', nok: null })
  })
})

describe('normalizeMerchant', () => {
  it.each([
    ['REMA 1000 SOLSIDEN', 'rema 1000 solsiden'],
    ['SumUp *Kafé Lyche', 'kafe lyche'],
    ['WIDERØE', 'wideroe'],
    ['Værnes-Ekspressen', 'vaernes ekspressen'],
    ['Elkjøp Lade 123456789', 'elkjop lade'],
    ['7-Eleven Bakklandet', '7 eleven bakklandet'],
    ['  ', ''],
  ])('%s → %s', (raw, key) => expect(normalizeMerchant(raw)).toBe(key))
})

describe('classifica', () => {
  it.each([
    ['REMA 1000 SOLSIDEN', 'spesa', 'rema'],
    ['COOP EXTRA MOHOLT', 'spesa', 'coop-extra'],
    ['Coop Obs Bygg Lade', 'casa', null],
    ['KIWI 505 BAKKLANDET', 'spesa', 'kiwi'],
    ['AtB AS', 'trasporti', null],
    ['Vy', 'trasporti', null],
    ['FLYTOGET AS', 'trasporti', null],
    ['SAS', 'viaggi', null],
    ['Norwegian Air Shuttle', 'viaggi', null],
    ['Espresso House Nordre', 'fuori', null],
    ['Spotify P1234', 'abbonamenti', null],
    ['Vitusapotek Solsiden', 'salute', null],
    ['Studentersamfundet i Trondheim', null, null],
    ['Vyborg Antikk', null, null], // "vy" solo come parola intera
  ])('%s → %s', (m, cat, chain) => {
    const c = classifyMerchant(m, [])
    expect([c.category, c.chainId]).toEqual([cat, chain])
  })

  it('le regole imparate vincono su quelle di base e valgono per altre filiali', () => {
    const r = ruleFromCorrection('Narvesen Torvet', 'spesa')!
    expect(r.merchant_key).toBe('narvesen torvet')
    expect(classifyMerchant('NARVESEN TORVET', [r]).category).toBe('spesa')
    expect(classifyMerchant('Narvesen Lade', [r]).category).toBe('fuori') // altra filiale: regola di base
    const brand = { merchant_key: 'samfundet', category: 'svago' as const, chain_id: null }
    expect(classifyMerchant('Samfundet Bar 2', [brand])).toMatchObject({ category: 'svago', source: 'user' })
  })

  it('la categoria scelta sul pagamento vince su tutto', () => {
    expect(classifyPayment(pay({ merchant: 'REMA 1000', category: 'casa' }), []).category).toBe('casa')
    expect(classifyPayment(pay({ merchant: 'REMA 1000', category: 'casa' }), []).chainId).toBe('rema')
  })
})

describe('abbinamento scontrino', () => {
  const p = pay({ merchant: 'REMA 1000 MOHOLT', amount_nok: 312.5 })
  it('stessa catena, importo entro 1 kr o 1%, entro 36 ore', () => {
    expect(paymentCandidates(rec({ total: 312.5 }), [p], [])).toHaveLength(1)
    expect(paymentCandidates(rec({ total: 313.4 }), [p], [])).toHaveLength(1)
    expect(paymentCandidates(rec({ total: 320 }), [p], [])).toHaveLength(0)
    expect(paymentCandidates(rec({ total: 312.5, chain_id: 'kiwi' }), [p], [])).toHaveLength(0)
    expect(paymentCandidates(rec({ total: 312.5, purchased_at: '2026-12-12T01:00:00Z' }), [p], [])).toHaveLength(0)
    expect(paymentCandidates(rec({ total: 312.5 }), [{ ...p, receipt_id: 'altro' }], [])).toHaveLength(0)
    expect(paymentCandidates(rec({ total: 312.5 }), [{ ...p, status: 'ignored' }], [])).toHaveLength(0)
  })
  it('un candidato → automatico; due → scegli tu', () => {
    const r1 = rec({ total: 312.5 })
    expect(planMatches([r1], [p], []).auto).toEqual([{ paymentId: p.id, receiptId: r1.id }])
    const p2 = pay({ merchant: 'Rema 1000 Lade', amount_nok: 312, paid_at: '2026-12-10T18:00:00Z' })
    const plan = planMatches([r1], [p, p2], [])
    expect(plan.auto).toEqual([])
    expect(plan.ambiguous).toEqual([{ receiptId: r1.id, paymentIds: [p.id, p2.id] }])
  })
})

describe('totali del mese', () => {
  const m = monthRange(new Date('2026-12-15T12:00:00'))
  it('mese di calendario', () => {
    expect(m.start.getDate()).toBe(1)
    expect(m.end.getMonth()).toBe(0)
    expect(monthRange(new Date('2026-12-15T12:00:00'), -1).start.getMonth()).toBe(10)
  })
  it('pagamenti + scontrini senza pagamento, senza contare due volte', () => {
    const r1 = rec({ total: 312.5 })
    const r2 = rec({ total: 80, chain_id: 'kiwi' })
    const old = rec({ total: 999, purchased_at: '2026-11-30T10:00:00Z' })
    const payments = [
      pay({ merchant: 'REMA 1000', amount_nok: 312.5, receipt_id: r1.id }), // abbinato a r1
      pay({ merchant: 'AtB', amount_nok: 44 }),
      pay({ merchant: 'Bar', amount_nok: 90, status: 'ignored' }),
      pay({ merchant: 'Boh', amount_raw: '12 EUR', amount_nok: null, status: 'review', flag: 'amount' }),
      pay({ merchant: 'Elkjøp', amount_nok: -200 }), // rimborso
      pay({ merchant: 'Sconosciuto SA', amount_nok: 30 }),
      pay({ merchant: 'AtB', amount_nok: 44, paid_at: '2026-11-30T10:00:00Z' }), // mese prima
    ]
    const t = monthTotals(payments, [r1, r2, old], [], m)
    expect(t.total).toBe(312.5 + 44 - 200 + 30 + 80)
    expect(t.byCategory.spesa).toBe(392.5)
    expect(t.byCategory.trasporti).toBe(44)
    expect(t.byCategory.shopping).toBe(-200)
    expect(t.byCategory.altro).toBe(30)
    expect(t.refunds).toBe(-200)
    expect(t.uncategorized).toBe(1)
    expect(t.movements.filter((x) => x.kind === 'receipt').map((x) => x.id)).toEqual([r2.id])
  })
  it('da sistemare', () => {
    expect(needsAttention(pay({ amount_nok: null }), 'spesa')).toBe('amount')
    expect(needsAttention(pay({ status: 'review', flag: 'duplicate' }), 'spesa')).toBe('duplicate')
    expect(needsAttention(pay({}), null)).toBe('category')
    expect(needsAttention(pay({}), 'spesa')).toBe(null)
    expect(needsAttention(pay({ status: 'ignored', amount_nok: null }), null)).toBe(null)
  })
})
