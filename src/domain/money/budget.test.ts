import { describe, expect, it } from 'vitest'
import type { MoneyCategoryRow, Payment, RecurringPayment } from '../../data/types'
import { budgetPlan, suggestBudget } from './budget'
import { categoryOf, newCategoryId, resolveCategories } from './categories'
import { dueOccurrences, monthlyFixed, occurrenceKey, upcomingInMonth } from './recurring'
import { byWeekday, compareCategories, cumulative, topMerchants } from './stats'
import { budgetStatus, monthRange, monthTotals } from './totals'

const row = (o: Partial<MoneyCategoryRow>): MoneyCategoryRow => ({
  user_id: 'u', id: 'x', label: 'X', icon: '📦', kind: 'expense', budget: null, position: 100, hidden: false, custom: false, updated_at: '', ...o,
})
const pay = (o: Partial<Payment>): Payment => ({
  id: crypto.randomUUID(), user_id: 'u', source: 'manual', kind: 'expense', amount_raw: null, amount_nok: 100, merchant: 'X', card: null,
  paid_at: '2026-12-10T12:00:00Z', category: 'altro', chain_id: null, status: 'ok', flag: null, note: null, receipt_id: null,
  token_id: null, dedupe_key: null, created_at: '2026-12-10T12:00:00Z', ...o,
})
const rec = (o: Partial<RecurringPayment>): RecurringPayment => ({
  id: 'r1', user_id: 'u', label: 'Affitto', amount_nok: 4950, kind: 'expense', category: 'casa', day_of_month: 1, starts_on: '2026-10-01',
  active: true, created_at: '', ...o,
})
const dec = monthRange(new Date(2026, 11, 15))

describe('categorie', () => {
  it('base + modifiche + create da te, in ordine; Spesa prende il budget della spesa', () => {
    const cats = resolveCategories([
      row({ id: 'fuori', label: 'Bar e ristoranti', budget: 600 }),
      row({ id: 'u-palestra', label: 'Palestra', icon: '🏋️', custom: true, position: 5, budget: 300 }),
      row({ id: 'svago', hidden: true }),
    ], { monthly_budget: 4000 })
    expect(cats[0].id).toBe('spesa')
    expect(cats[0].budget).toBe(4000)
    expect(cats.find((c) => c.id === 'fuori')).toMatchObject({ label: 'Bar e ristoranti', budget: 600, custom: false })
    expect(cats.find((c) => c.id === 'u-palestra')).toMatchObject({ custom: true, budget: 300 })
    expect(cats.find((c) => c.id === 'svago')?.hidden).toBe(true)
    expect(cats.filter((c) => c.kind === 'income').map((c) => c.id)).toContain('borsa')
  })
  it('categoria sconosciuta (cancellata) → Altro', () => {
    expect(categoryOf('u-cancellata')?.id).toBe('altro')
    expect(categoryOf(null)).toBeUndefined()
  })
  it('id nuovo dal nome, senza accenti e unico', () => {
    expect(newCategoryId('Caffè & Brød', [])).toBe('u-caffe-brod')
    expect(newCategoryId('Palestra', ['u-palestra'])).toBe('u-palestra-2')
  })
})

describe('budget', () => {
  const cats = resolveCategories([row({ id: 'casa', budget: 5000 }), row({ id: 'fuori', budget: 700 })], { monthly_budget: 3000 })
  it('totale scritto da te, buste dentro, resto fuori dalle buste', () => {
    expect(budgetPlan(cats, { total_budget: 10000 })).toEqual({ total: 10000, explicit: true, assigned: 8700, unassigned: 1300 })
  })
  it('senza totale il budget è la somma delle buste', () => {
    expect(budgetPlan(cats, { total_budget: null })).toMatchObject({ total: 8700, explicit: false, unassigned: 0 })
    expect(budgetPlan(resolveCategories([]), { total_budget: null }).total).toBeNull()
  })
  it('stato: resta, al giorno, previsione e semaforo', () => {
    const st = budgetStatus(5000, 10000, dec, new Date(2026, 11, 15, 12))
    expect(st.left).toBe(5000)
    expect(st.daysLeft).toBe(17)
    expect(st.perDay).toBeCloseTo(5000 / 17)
    expect(st.state).toBe('warn') // 5000 in 14,5 giorni: a fine mese ~10700
    expect(budgetStatus(2000, 10000, dec, new Date(2026, 11, 15)).state).toBe('ok')
    expect(budgetStatus(12000, 10000, dec, new Date(2026, 11, 15)).state).toBe('over')
    // mese passato: niente previsione, 0 giorni
    expect(budgetStatus(9000, 10000, dec, new Date(2027, 0, 5))).toMatchObject({ daysLeft: 0, projected: 9000, state: 'ok' })
  })
  it("le spese fisse non si moltiplicano: l'affitto del 1° non fa sforare", () => {
    const now = new Date(2026, 11, 3, 12)
    expect(budgetStatus(4950, 5000, dec, now).state).toBe('warn')
    expect(budgetStatus(4950, 5000, dec, now, 4950).state).toBe('ok')
    // e quelle ancora da arrivare entrano nella previsione
    expect(budgetStatus(0, 5000, dec, now, 0, 4950).projected).toBe(4950)
    const t = monthTotals([pay({ amount_nok: 4950, category: 'casa', source: 'recurring' }), pay({ amount_nok: 50, category: 'casa' })], [], [], dec)
    expect(t.fixed).toBe(4950)
    expect(t.fixedByCategory.casa).toBe(4950)
  })
  it('budget suggerito: media dei mesi con spese, a 50 kr', () => {
    expect(suggestBudget([410, 0, 530])).toBe(500)
    expect(suggestBudget([0, 0])).toBeNull()
  })
})

describe('entrate', () => {
  it('le entrate non sono uscite: totale, entrate e categorie separate', () => {
    const t = monthTotals([
      pay({ amount_nok: 300, category: 'fuori' }),
      pay({ amount_nok: 3200, kind: 'income', category: 'lavoro' }),
      pay({ amount_nok: 500, kind: 'income', category: null }),
      pay({ amount_nok: 999, kind: 'income', status: 'ignored' }),
    ], [], [], dec)
    expect(t.total).toBe(300)
    expect(t.income).toBe(3700)
    expect(t.byCategory.lavoro).toBe(3200)
    expect(t.byCategory['entrate-altro']).toBe(500)
    expect(t.uncategorized).toBe(0)
  })
})

describe('spese fisse', () => {
  it('una per mese dal primo mese, solo fino a oggi, con chiave unica', () => {
    const due = dueOccurrences([rec({})], new Date(2026, 11, 15, 12))
    expect(due.map((d) => d.dedupe_key)).toEqual(['fissa:r1:2026-10', 'fissa:r1:2026-11', 'fissa:r1:2026-12'])
    expect(due[0]).toMatchObject({ amount_nok: 4950, category: 'casa', kind: 'expense', source: 'recurring', merchant: 'Affitto' })
    // il 20 non è ancora arrivato
    expect(dueOccurrences([rec({ day_of_month: 20, starts_on: '2026-12-01' })], new Date(2026, 11, 15))).toEqual([])
    // in pausa: niente
    expect(dueOccurrences([rec({ active: false })], new Date(2026, 11, 15))).toEqual([])
  })
  it('giorno 31 = ultimo giorno dei mesi corti', () => {
    const due = dueOccurrences([rec({ day_of_month: 31, starts_on: '2027-02-01' })], new Date(2027, 2, 1, 12))
    expect(new Date(due[0].paid_at).getDate()).toBe(28)
    expect(occurrenceKey({ id: 'a' }, 2027, 1)).toBe('fissa:a:2027-02')
  })
  it('recupera al massimo 12 mesi', () => {
    expect(dueOccurrences([rec({ starts_on: '2020-01-01' })], new Date(2026, 11, 15))).toHaveLength(12)
  })
  it('in arrivo questo mese e totale al mese', () => {
    const list = [rec({}), rec({ id: 'r2', label: 'Telefono', day_of_month: 20, amount_nok: 299 }), rec({ id: 'r3', kind: 'income', amount_nok: 3200, day_of_month: 25 })]
    expect(upcomingInMonth(list, dec, new Date(2026, 11, 15)).map((x) => x.r.id)).toEqual(['r2', 'r3'])
    expect(monthlyFixed(list)).toEqual({ expense: 5249, income: 3200 })
  })
})

describe('statistiche', () => {
  const t = monthTotals([
    pay({ amount_nok: 100, paid_at: new Date(2026, 11, 1, 10).toISOString(), merchant: 'Espresso House Solsiden', category: 'fuori' }),
    pay({ amount_nok: 50, paid_at: new Date(2026, 11, 3, 10).toISOString(), merchant: 'Espresso House Nordre', category: 'fuori' }),
    pay({ amount_nok: 4950, paid_at: new Date(2026, 11, 1, 8).toISOString(), merchant: 'Affitto', category: 'casa', source: 'recurring' }),
    pay({ amount_nok: 1000, paid_at: new Date(2026, 11, 2, 8).toISOString(), kind: 'income', category: 'lavoro' }),
  ], [], [], dec)
  it('cumulata giorno per giorno, senza entrate', () => {
    expect(cumulative(t.movements, dec, new Date(2026, 11, 3, 20)).map((x) => x.value)).toEqual([5050, 5050, 5100])
    expect(cumulative(t.movements, dec)).toHaveLength(31)
  })
  it('esercenti raggruppati per nome', () => {
    expect(topMerchants(t.movements, (id) => id)[1]).toMatchObject({ name: 'Espresso House', total: 150, count: 2 })
  })
  it('giorni della settimana senza le spese fisse', () => {
    const w = byWeekday(t.movements, dec.start, new Date(2026, 11, 8))
    expect(w[1]).toBe(100) // martedì 1/12: solo il caffè, non l'affitto
  })
  it('confronto con la media dei mesi prima', () => {
    const prev = monthTotals([pay({ amount_nok: 400, paid_at: new Date(2026, 10, 5).toISOString(), category: 'fuori' })], [], [], monthRange(new Date(2026, 10, 5)))
    expect(compareCategories(t, [prev], ['fuori', 'svago'])).toEqual([{ id: 'fuori', now: 150, avg: 400, diff: -250 }])
  })
})
