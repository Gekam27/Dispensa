import { describe, expect, it } from 'vitest'
import { fetchSsbFood, personalInflation, readSsbSeries, ssbChange } from './inflation'

const l = (item: string, day: string, total: number) => ({ item_id: item, purchased_at: `${day}T12:00:00Z`, line_total: total, quantity: 1, unit_size: 1 })

describe('personalInflation', () => {
  it("confronta l'ultimo mese con il periodo più lontano entro un anno, pesato sulla spesa", () => {
    const lines = [
      l('riso', '2025-11-20', 20), l('riso', '2026-11-20', 22), // +10%
      l('pollo', '2025-11-25', 100), l('pollo', '2026-12-01', 100), l('pollo', '2026-12-10', 100), // 0%
    ]
    const r = personalInflation(lines, new Date('2026-12-15'))!
    expect(r.items).toBe(2)
    expect(r.months).toBe(12)
    expect(r.pct).toBe(1) // 22*10% / 222
    expect(r.movers[0]).toEqual({ item_id: 'riso', pct: 10 })
  })

  it('null con meno di 2 mesi tra i due periodi', () => {
    expect(personalInflation([l('riso', '2026-11-01', 20), l('riso', '2026-12-01', 22)], new Date('2026-12-15'))).toBeNull()
  })
})

describe('SSB', () => {
  const body = { id: ['Konsumgrp', 'ContentsCode', 'Tid'], size: [1, 1, 3], value: [130, 131.3, 132.6],
    dimension: { Tid: { category: { index: { '2026M09': 0, '2026M10': 1, '2026M11': 2 } } } } }

  it('legge json-stat2 e calcola la variazione dal mese giusto', () => {
    const s = readSsbSeries(body)
    expect(s.get('2026M10')).toBe(131.3)
    expect(ssbChange(s, new Date('2026-09-15'))).toEqual({ pct: 2, fromMonth: '2026M09', toMonth: '2026M11' })
  })

  it('se SSB non risponde non si rompe niente', async () => {
    localStorage.clear()
    const s = await fetchSsbFood((async () => { throw new TypeError('Failed to fetch') }) as typeof fetch)
    expect(s.size).toBe(0)
  })
})
