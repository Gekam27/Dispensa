import { describe, expect, it } from 'vitest'
import type { Price } from '../../data/types'
import { INGREDIENTS } from './catalog'
import { MIN_DROP, isoWeek, recipeCost, shoppingFor, weeklyMenu } from './menu'
import { nonnaIndex, STAPLES } from './nonna'
import { bestPriceAt, ingredientPrices, matchIngredients, norm, priceStats, type ItemPriceStats } from './prices'
import { RECIPES } from './recipes'

const item = (id: string, name: string, search_terms: string[] = []) => ({ id, name, search_terms, archived: false })
const obs = (chain_id: string, price_per_unit: number, observed_at: string, source: Price['source'] = 'api') => ({ chain_id, price_per_unit, observed_at, source })
const noLoyalty = new Map<string, number>()

describe('catalogo e ricette', () => {
  it('ha circa 60 ricette con ingredienti validi e id unici', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(55)
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length)
    expect(new Set(INGREDIENTS.map((i) => i.id)).size).toBe(INGREDIENTS.length)
  })
  it('ogni ingrediente del cesto Nonna e dei sostituti è nel catalogo', () => {
    const ids = new Set(INGREDIENTS.map((i) => i.id))
    for (const s of STAPLES) for (const id of [s.id, ...s.subs.map((x) => x.id)]) expect(ids.has(id)).toBe(true)
  })
})

describe('collegamento ingredienti → voci', () => {
  it('normalizza accenti e apostrofi', () => expect(norm("Olio d'Oliva  ")).toBe('olio d oliva'))
  it('preferisce i nomi esatti, poi le parole, e non usa due volte la stessa voce', () => {
    const m = matchIngredients([item('1', 'Bacon'), item('2', 'Petto di pollo'), item('3', 'Riso Arborio'), item('4', 'Riso'), item('5', 'Formaggio grattugiato', ['parmesan'])])
    expect(m.get('pancetta')).toBe('1')
    expect(m.get('pollo')).toBe('2')
    expect(m.get('arborio')).toBe('3')
    expect(m.get('riso')).toBe('4')
    expect(m.get('parmigiano')).toBe('5')
  })
})

describe('prezzi e cali', () => {
  it('prende l\'ultima osservazione per catena, lo scontrino vince a parità di giorno, il bonus conta', () => {
    const h = [obs('rema', 100, '2026-12-01'), obs('rema', 90, '2026-12-10'), obs('kiwi', 95, '2026-12-10', 'receipt'), obs('kiwi', 80, '2026-12-10')]
    expect(bestPriceAt(h, '2026-12-15', noLoyalty)).toMatchObject({ chainId: 'rema', perUnit: 90 })
    expect(bestPriceAt(h, '2026-12-15', new Map([['kiwi', 10]]))).toMatchObject({ chainId: 'kiwi', perUnit: 85.5 })
    expect(bestPriceAt(h, '2027-02-01', noLoyalty)).toBeNull()
  })
  it('calcola il calo rispetto al prezzo migliore abituale', () => {
    const h = [80, 70, 60, 45, 30, 15].map((ago) => obs('rema', 100, new Date(Date.parse('2026-12-15') - ago * 864e5).toISOString().slice(0, 10)))
    h.push(obs('kiwi', 80, '2026-12-14'))
    const s = priceStats(h, '2026-12-15', noLoyalty)!
    expect(s.usual).toBe(100)
    expect(s.drop).toBeCloseTo(0.2)
  })
  it('senza storico non inventa cali', () => {
    expect(priceStats([obs('rema', 50, '2026-12-14')], '2026-12-15', noLoyalty)!.drop).toBeNull()
  })
})

function pricesWith(drops: Record<string, number>) {
  const match = new Map(Object.keys(drops).map((id) => [id, 'item-' + id]))
  const stats = new Map<string, ItemPriceStats | null>(Object.entries(drops).map(([id, drop]) => {
    const est = INGREDIENTS.find((i) => i.id === id)!.est
    return ['item-' + id, { now: { chainId: 'kiwi', perUnit: est * (1 - drop), observedAt: '2026-12-14' }, usual: est, drop }]
  }))
  return ingredientPrices(match, stats)
}

describe('menu al contrario', () => {
  it('sceglie piatti con gli ingredienti scesi, vari e senza ripetere l\'ingrediente principale', () => {
    const menu = weeklyMenu(pricesWith({ macinato: 0.25, salmone: 0.2, pasta: 0.02 }), { week: 1 })
    expect(menu).toHaveLength(4)
    expect(menu[0].reason).toBe('calo')
    expect(menu.slice(0, 2).map((d) => d.recipe.ingredients[0].id).sort()).toEqual(['macinato', 'salmone'])
    const mains = menu.map((d) => d.recipe.ingredients[0].id)
    expect(new Set(mains).size).toBe(mains.length)
    expect(menu[0].drops[0].drop).toBeGreaterThanOrEqual(MIN_DROP)
  })
  it('senza cali propone i piatti economici e ruota con la settimana', () => {
    const p = pricesWith({})
    const a = weeklyMenu(p, { week: 1 })
    expect(a.every((d) => d.reason === 'economico')).toBe(true)
    expect(a.map((d) => d.recipe.id)).not.toEqual(weeklyMenu(p, { week: 2 }).map((d) => d.recipe.id))
  })
  it('costo a porzione e lista della spesa sommata', () => {
    const p = pricesWith({})
    const carbonara = RECIPES.find((r) => r.id === 'carbonara')!
    expect(recipeCost(carbonara, p).perPortion).toBeCloseTo(0.1 * 25 + 0.05 * 200 + 1.5 * 3.5 + 0.025 * 380)
    const shop = shoppingFor(weeklyMenu(p, { week: 3 }), 2, p)
    expect(shop.every((s) => s.qty > 0 && s.estimated)).toBe(true)
  })
  it('settimana ISO', () => {
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1)
    expect(isoWeek(new Date(2026, 11, 15))).toBe(51)
  })
})

describe('Indice Nonna', () => {
  it('somma il cesto e trova il sostituto che fa risparmiare', () => {
    const idx = nonnaIndex(pricesWith({}), new Map(), noLoyalty, '2026-12-15')
    expect(idx.total).toBeGreaterThan(0)
    expect(idx.withSubs).toBeLessThan(idx.total)
    expect(idx.rows.find((r) => r.staple.id === 'parmigiano')!.bestSub!.price.ingredient.id).toBe('grana')
    expect(idx.pricedCount).toBe(0)
    expect(idx.change).toBeNull()
  })
  it('variazione in 30 giorni sugli ingredienti con prezzo', () => {
    const p = pricesWith({ pasta: 0 })
    const now = p.get('pasta')!.perUnit
    const history = new Map([['item-pasta', [obs('rema', now * 1.25, '2026-11-14'), obs('rema', now, '2026-12-14')]]])
    const idx = nonnaIndex(p, history, noLoyalty, '2026-12-15')
    expect(idx.change!.over).toBe(1)
    expect(idx.change!.pct).toBeCloseTo(-0.2)
  })
})
