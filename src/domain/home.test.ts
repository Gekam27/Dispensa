import { describe, expect, it } from 'vitest'
import type { CurrentPrice, Forecast, LineSpend } from '../data/types'
import {
  challengeDays, challengeTarget, dailyAllowance, evaluateForecasts, examActive, forecastAccuracy, ghostBasket, oneStoreRun, paydayIn,
  payPeriod, suggestAmount, weekRecap, ymd,
} from './home'

const line = (p: Partial<LineSpend>): LineSpend => ({
  line_id: 'l', user_id: 'u', receipt_id: 'r', chain_id: 'rema', purchased_at: '2026-12-10T12:00:00', item_id: 'riso',
  category_id: 'pasta-riso', raw_name: 'RIS 1KG', quantity: 1, unit_size: 1, unit: 'kg', line_total: 30, real_total: 30, shared: false, ...p,
})
const now = new Date('2026-12-17T18:00:00')

describe('Lånekassen', () => {
  it('il 15, anticipato se weekend o festivo', () => {
    expect(ymd(paydayIn(2026, 11))).toBe('2026-12-15') // martedì
    expect(ymd(paydayIn(2026, 10))).toBe('2026-11-13') // 15 nov 2026 è domenica
    expect(ymd(paydayIn(2025, 3))).toBe('2025-04-15')
    expect(ymd(paydayIn(2022, 3))).toBe('2022-04-13') // 15 apr 2022 venerdì santo, 14 giovedì santo
  })
  it('periodo corrente', () => {
    const { prev, next } = payPeriod(now)
    expect(ymd(prev)).toBe('2026-12-15')
    expect(ymd(next)).toBe('2027-01-15')
    expect(ymd(payPeriod(new Date('2026-12-15T08:00:00')).prev)).toBe('2026-12-15')
    expect(ymd(payPeriod(new Date('2026-12-14T08:00:00')).prev)).toBe('2026-11-13')
  })
  it('kr al giorno: la spesa di oggi non cambia il numero di oggi', () => {
    const lines = [line({ purchased_at: '2026-12-16T12:00:00', real_total: 300 }), line({ purchased_at: '2026-12-17T10:00:00', real_total: 50 }),
      line({ purchased_at: '2026-12-10T10:00:00', real_total: 999 })]
    const a = dailyAllowance(lines, 3000, now)
    expect(a.daysLeft).toBe(29)
    expect(a.perDay).toBeCloseTo(2700 / 29)
    expect(a.todayLeft).toBeCloseTo(2700 / 29 - 50)
    expect(a.left).toBe(2650)
  })
})

describe('scontrino previsto', () => {
  const f = (p: Partial<Forecast>): Forecast => ({ id: 'f', created_at: '2026-12-16T10:00:00', amount: 100, chain_id: null, planned_item_ids: [], ...p })
  it('abbina il primo scontrino dopo e trova le righe non previste', () => {
    const lines = [
      line({ receipt_id: 'a', purchased_at: '2026-12-15T10:00:00' }),
      line({ receipt_id: 'b', purchased_at: '2026-12-16T11:00:00', real_total: 80 }),
      line({ receipt_id: 'b', purchased_at: '2026-12-16T11:00:00', item_id: 'cioccolato', raw_name: 'SJOKOLADE', real_total: 40 }),
    ]
    const { results, open } = evaluateForecasts([f({ planned_item_ids: ['riso'] }), f({ id: 'g', created_at: '2026-12-17T09:00:00' })], lines)
    expect(open.map((x) => x.id)).toEqual(['g'])
    expect(results[0].receipt_id).toBe('b')
    expect(results[0].diff).toBe(20)
    expect(results[0].unplannedTotal).toBe(40)
    expect(forecastAccuracy(results)!.avgOver).toBeCloseTo(0.2)
  })
  it('stima dall\'ultimo prezzo pagato', () => {
    expect(suggestAmount(['riso', 'x'], [line({ real_total: 10, purchased_at: '2026-12-01T10:00:00' }), line({ real_total: 12 })])).toBe(12)
  })
})

describe('spesa fantasma', () => {
  it('confronta col prezzo più basso visto entro 3 settimane', () => {
    const lines = [
      line({ purchased_at: '2026-12-10T12:00:00', line_total: 40, real_total: 40, chain_id: 'meny' }),
      line({ purchased_at: '2026-12-05T12:00:00', line_total: 30, real_total: 30, chain_id: 'rema' }),
      line({ purchased_at: '2026-06-05T12:00:00', line_total: 10, real_total: 10, chain_id: 'kiwi' }), // troppo lontano per il confronto
    ]
    const g = ghostBasket(lines, [], now)
    expect(g.loss).toBeCloseTo(10)
    expect(g.byItem[0]).toMatchObject({ item_id: 'riso', bestChain: 'rema' })
    expect(g.byChain[0].chain_id).toBe('meny')
  })
  it('usa anche i prezzi API', () => {
    const p: CurrentPrice = { user_id: 'u', item_id: 'riso', chain_id: 'kiwi', product_id: null, price: 20, price_per_unit: 20, source: 'api', observed_at: '2026-12-12' }
    expect(ghostBasket([line({})], [p], now).loss).toBeCloseTo(10)
  })
})

describe('riepilogo e sfida', () => {
  it('riepilogo della settimana', () => {
    const lines = [line({ purchased_at: '2026-12-08T12:00:00', line_total: 31, real_total: 30 }), line({ purchased_at: '2026-12-02T12:00:00', real_total: 50 })]
    const r = weekRecap(lines, [], new Date(2026, 11, 7), (id) => id ?? '?')
    expect(r).toMatchObject({ total: 30, prevTotal: 50, receipts: 1, days: 1 })
    expect(r.bonus).toBeCloseTo(1)
  })
  it('giorni della sfida e serie', () => {
    const c = { start: '2026-12-14', end: '2026-12-19', daily_target: 50 }
    const lines = [line({ purchased_at: '2026-12-14T12:00:00', real_total: 80 }), line({ purchased_at: '2026-12-15T12:00:00', real_total: 20 })]
    const r = challengeDays(c, lines, now)
    expect(r.days.map((d) => d.status)).toEqual(['over', 'ok', 'ok', 'today', 'future'])
    expect(r).toMatchObject({ won: 2, played: 3, streak: 2, finished: false })
    expect(challengeTarget(93.4)).toBe(90)
  })
  it('modalità esami e spesa in un solo negozio', () => {
    expect(examActive('2026-12-17', now)).toBe(true)
    expect(examActive('2026-12-16', now)).toBe(false)
    const p = (item_id: string, chain_id: string, ppu: number): CurrentPrice =>
      ({ user_id: 'u', item_id, chain_id, product_id: null, price: ppu, price_per_unit: ppu, source: 'api', observed_at: '2026-12-12' })
    expect(oneStoreRun(['a', 'b'], [p('a', 'kiwi', 10), p('b', 'kiwi', 10), p('a', 'rema', 5)], () => 1)).toMatchObject({ chain_id: 'kiwi', covered: 2 })
  })
})
