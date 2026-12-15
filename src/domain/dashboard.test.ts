import { describe, expect, it } from 'vitest'
import type { LineSpend } from '../data/types'
import { monthProjection, paidLessAlerts, paidPoints, periodStart, rhythmHints, spendBy, spendOverTime } from './dashboard'

const line = (p: Partial<LineSpend>): LineSpend => ({
  line_id: 'l', user_id: 'u', receipt_id: 'r', chain_id: 'rema', purchased_at: '2026-12-10T12:00:00', item_id: 'riso',
  category_id: 'pasta-riso', raw_name: 'RIS 1KG', quantity: 1, unit_size: 1, unit: 'kg', line_total: 30, real_total: 30, shared: false, ...p,
})
const now = new Date('2026-12-15T18:00:00')

describe('dashboard', () => {
  it('la settimana parte di lunedì', () => {
    expect(periodStart(now, 'week').getDay()).toBe(1)
    expect(periodStart(now, 'week').getDate()).toBe(14)
  })

  it('somma la spesa vera per mese e per catena', () => {
    const lines = [line({ real_total: 10 }), line({ chain_id: 'kiwi', real_total: 5 }), line({ purchased_at: '2026-11-30T12:00:00', real_total: 99 })]
    const months = spendOverTime(lines, 'month', 2, now)
    expect(months.map((m) => m.total)).toEqual([99, 15])
    expect(spendBy(lines, 'chain', months[1].start, months[1].end)).toEqual([{ id: 'rema', total: 10 }, { id: 'kiwi', total: 5 }])
  })

  it('prevede la fine del mese', () => {
    expect(Math.round(monthProjection(1500, now).projected)).toBe(3100)
  })

  it('avvisa se 2 settimane fa hai pagato meno', () => {
    const pts = paidPoints([
      line({ purchased_at: '2026-12-14T12:00:00', line_total: 36 }),
      line({ purchased_at: '2026-12-01T12:00:00', chain_id: 'kiwi', line_total: 30 }),
      line({ purchased_at: '2026-10-01T12:00:00', line_total: 10 }), // troppo vecchio
    ])
    const [a] = paidLessAlerts(pts, now)
    expect(a.better.chain_id).toBe('kiwi')
    expect(a.saving).toBeCloseTo(1 / 6)
    expect(paidLessAlerts(pts.slice(0, 1), now)).toEqual([])
  })

  it('il prezzo al kg tiene conto del formato', () => {
    expect(paidPoints([line({ quantity: 2, unit_size: 0.4, line_total: 80 })])[0].ppu).toBe(100)
  })

  it('suggerisce quello che compri di solito', () => {
    const d = (s: string) => line({ purchased_at: `2026-${s}T12:00:00` })
    const hints = rhythmHints([d('11-01'), d('11-11'), d('11-21'), d('12-01'), line({ item_id: 'latte', purchased_at: '2026-12-14T12:00:00' })], now)
    expect(hints).toEqual([{ item_id: 'riso', every: 10, since: 14 }])
  })
})

describe('usualQty', () => {
  it('mediana nell\'unità della voce, arrotondata', async () => {
    const { usualQty } = await import('./dashboard')
    const l = (quantity: number, unit_size: number | null) => ({ item_id: 'm', quantity, unit_size })
    expect(usualQty([l(1, 0.4), l(2, 0.4), l(1, 0.4)], 'm', 'kg')).toBe(0.4)
    expect(usualQty([l(2, null), l(3, null), l(2, null)], 'm', 'pz')).toBe(2)
    expect(usualQty([], 'm', 'kg')).toBeNull()
  })
})

describe('savingsVsUsual', () => {
  it('confronta col prezzo solito e conta anche quando paghi di più', async () => {
    const { savingsVsUsual } = await import('./dashboard')
    const l = (day: string, total: number) => ({ item_id: 'riso', chain_id: 'kiwi', purchased_at: `2026-${day}T10:00:00Z`, line_total: total, quantity: 1, unit_size: 1 })
    const lines = [l('10-01', 30), l('10-15', 30), l('11-01', 32), l('12-01', 25), l('12-10', 40)]
    const s = savingsVsUsual(lines, new Date('2026-12-01'), new Date('2027-01-01'))
    expect(s.compared).toBe(2)
    expect(s.saved).toBe(5) // 30 di solito, pagato 25
    expect(s.overpaid).toBe(10) // mediana di 30,30,32,25 = 30 → pagato 40
  })
})
