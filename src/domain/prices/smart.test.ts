import { describe, expect, it } from 'vitest'
import { buildPriceTable } from './baseline'
import { activeBonuses, DEFAULT_CATEGORY_BONUSES, isoWeek, remindersFor, DEFAULT_REMINDERS } from './offers'
import { planShopping } from './shoppingPlan'
import { isThursday, nextTrippelDay, trippelAdvice, EXPECTED_TRIPPEL_DATES } from './trippelTrumf'

const chains = [
  { id: 'rema', loyalty_program: 'ae' as const },
  { id: 'kiwi', loyalty_program: 'trumf' as const },
]
const row = (item_id: string, chain_id: string, price_per_unit: number) => ({ item_id, chain_id, price_per_unit, source: 'api' as const, observed_at: '2026-12-14' })

describe('il tuo tempo vale', () => {
  const table = buildPriceTable([row('mac', 'kiwi', 100), row('mac', 'rema', 150), row('latte', 'kiwi', 30), row('latte', 'rema', 20)], chains, [], { today: '2026-12-15' })
  const list = [{ itemId: 'mac', qty: 1 }, { itemId: 'latte', qty: 4 }]
  // Solo Kiwi 220, Kiwi + Rema 180: risparmio 40.

  it('senza valore del tempo, il secondo negozio passa la soglia', () => {
    const r = planShopping(list, table, { minSavingPerExtraStore: 30, chainIds: ['kiwi', 'rema'] })
    expect(r.recommended.stores).toHaveLength(2)
    expect(r.recommended.travelCost).toBe(0)
  })

  it('il tragitto in più si mangia il risparmio', () => {
    const r = planShopping(list, table, {
      minSavingPerExtraStore: 0,
      chainIds: ['kiwi', 'rema'],
      hourlyValue: 150,
      travelMinutes: { kiwi: 10, rema: 20 },
    })
    // Rema in più = 20 min = 50 kr > 40 kr risparmiati.
    expect(r.recommended.stores.map((s) => s.chainId)).toEqual(['kiwi'])
    expect(r.recommended.travelCost).toBe(25)
    expect(r.recommended.effectiveTotal).toBe(245)
    expect(r.reason).toContain('Non ne vale la pena')
  })

  it('conta il tempo anche nella scelta del negozio unico', () => {
    const t = buildPriceTable([row('mac', 'kiwi', 100), row('mac', 'rema', 110)], chains, [], { today: '2026-12-15' })
    const r = planShopping([{ itemId: 'mac', qty: 1 }], t, { minSavingPerExtraStore: 30, chainIds: ['kiwi', 'rema'], hourlyValue: 120, travelMinutes: { kiwi: 30, rema: 5 } })
    expect(r.recommended.stores[0].chainId).toBe('rema')
  })

  it('con il risparmio sopra il tempo, ci va lo stesso e lo dice', () => {
    const r = planShopping(list, table, { minSavingPerExtraStore: 0, chainIds: ['kiwi', 'rema'], hourlyValue: 60, travelMinutes: { rema: 10 } })
    expect(r.recommended.stores).toHaveLength(2)
    expect(r.reason).toContain('di tempo')
  })
})

describe('bonus per categoria e Trippel-Trumf nella tabella', () => {
  const current = [row('mele', 'kiwi', 30), row('mele', 'rema', 28), row('riso', 'kiwi', 40)]
  const categoryOf = new Map([['mele', 'frutta-verdura'], ['riso', 'pasta-riso']])
  const loyalty = [{ user_id: 'u', program: 'trumf' as const, percent: 1 }]

  it('aggiunge il bonus solo alla catena e categoria giuste', () => {
    const bonuses = activeBonuses(DEFAULT_CATEGORY_BONUSES.map((b) => ({ ...b, enabled: b.chainId === 'kiwi' })))
    const t = buildPriceTable(current, chains, loyalty, { today: '2026-12-15', categoryOf, categoryBonuses: bonuses })
    expect(t.get('mele')?.get('kiwi')).toMatchObject({ bonusPct: 16, realPerUnit: 25.2 })
    expect(t.get('mele')?.get('rema')?.bonusPct).toBe(0)
    expect(t.get('riso')?.get('kiwi')?.bonusPct).toBe(1)
  })

  it('i bonus spenti non contano', () => {
    expect(activeBonuses(DEFAULT_CATEGORY_BONUSES)).toEqual([])
  })

  it('Trippel-Trumf sostituisce la % Trumf', () => {
    const t = buildPriceTable(current, chains, loyalty, { today: '2026-12-15', loyaltyOverride: { trumf: 3 } })
    expect(t.get('riso')?.get('kiwi')?.realPerUnit).toBe(38.8)
    expect(t.get('mele')?.get('rema')?.bonusPct).toBe(0)
  })
})

describe('giovedì Trippel-Trumf', () => {
  it('le date previste sono giovedì', () => {
    expect(EXPECTED_TRIPPEL_DATES.every(isThursday)).toBe(true)
  })

  it('trova il prossimo, confermato prima del previsto', () => {
    expect(nextTrippelDay('2026-12-15', { confirmed: [] })).toEqual({ date: '2027-01-14', confirmed: false, daysAway: 30 })
    expect(nextTrippelDay('2026-12-15', { confirmed: ['2026-12-17'] })).toEqual({ date: '2026-12-17', confirmed: true, daysAway: 2 })
    expect(nextTrippelDay('2027-01-14', { confirmed: [] })?.daysAway).toBe(0)
    expect(nextTrippelDay('2026-12-15', { confirmed: [], dismissed: ['2027-01-14'] })?.date).toBe('2027-02-18')
    expect(nextTrippelDay('2026-12-15', { confirmed: [], useExpected: false })).toBeNull()
  })

  it('consiglia di aspettare solo se è vicino e conviene', () => {
    const day = { date: '2026-12-17', confirmed: true, daysAway: 2 }
    expect(trippelAdvice(500, 490, day)).toEqual({ saving: 10, wait: true })
    expect(trippelAdvice(500, 498, day).wait).toBe(false)
    expect(trippelAdvice(500, 490, { ...day, daysAway: 30 }).wait).toBe(false)
  })
})

describe('promemoria offerte', () => {
  it('settimana ISO', () => {
    expect(isoWeek('2026-12-15')).toBe('2026-W51')
    expect(isoWeek('2027-01-01')).toBe('2026-W53')
    expect(isoWeek('2024-12-30')).toBe('2025-W01')
  })

  it('solo le catene del piano, fatto per questa settimana', () => {
    const r = remindersFor(['rema', 'coop-prix'], DEFAULT_REMINDERS, { ae: '2026-W51', coop: '2026-W50' }, '2026-12-16')
    expect(r.map((x) => [x.id, x.done])).toEqual([['ae', true], ['coop', false]])
  })
})
