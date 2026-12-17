import { describe, expect, it } from 'vitest'
import { memorySource } from '../../data/memorySource'
// Resoconto inventato: il resoconto vero si carica dalla pagina Importa e non sta nella repo.
import report from './fixtures/resoconto-esempio.md?raw'
import { comparablePrice, importPriceHistory, parsePriceReport, planPriceImport, REPORT_VOCI, voceFor } from './priceHistory'

const parsed = parsePriceReport(report)
const row = (raw: string) => parsed.rows.find((r) => r.rawName === raw)!

describe('resoconto prezzi', () => {
  it('legge tutte le tabelle dei negozi, non il confronto', () => {
    expect(parsed.year).toBe(2026)
    expect(parsed.rows.length).toBe(20)
    expect(parsed.rows.some((r) => r.store.startsWith('Confronto'))).toBe(false)
    expect(new Set(parsed.rows.map((r) => r.store))).toContain('Rema 1000')
  })

  it('riconosce catena, prezzo, confezione e data', () => {
    const r = row('KJØTTDEIG 400G')
    expect(r).toMatchObject({ chainId: 'rema', product: 'Macinato', price: 160, basis: 'kg', date: '2026-11-10' })
    expect(r.pack).toEqual({ qty: 400, unit: 'g', price: 64 })
    expect(row('COOP KARBONADER 450G').chainId).toBe('coop-extra')
    expect(row('PIZZA SPECIALE 570G').chainId).toBe('coop-mega')
    expect(row('NYPOTET 1 KG GULE').doubtful).toBe(true)
    expect(row('BANAN PRIMA').loose).toBe(true)
    expect(row('OREGANO 28G').price).toBe(1400)
  })

  it('ogni tipo del resoconto ha una voce', () => {
    const missing = [...new Set(parsed.rows.map((r) => r.product))].filter((p) => !REPORT_VOCI[p])
    expect(missing).toEqual([])
  })

  it('prezzo confrontabile solo quando non si inventa niente', () => {
    expect(comparablePrice(row('KJØTTDEIG 400G'), voceFor(row('KJØTTDEIG 400G')))).toEqual({ price: 64, perUnit: 160 })
    // peso non indicato su una voce al kg: niente prezzo
    expect(comparablePrice(row('KJØTTDEIG 14%'), voceFor(row('KJØTTDEIG 14%')))).toBeNull()
    // uova: per uovo
    expect(comparablePrice(row('PRIMA EGG 18 M'), voceFor(row('PRIMA EGG 18 M')))).toEqual({ price: 59.4, perUnit: 3.3 })
    // avocado 2 pz: per pezzo
    expect(comparablePrice(row('AVOCADO MODEN 2PK'), voceFor(row('AVOCADO MODEN 2PK')))?.perUnit).toBe(14.5)
    // pane: per confezione, anche quando lo scontrino dà il peso
    expect(comparablePrice(row('HALVGROVT BRØD 700G'), voceFor(row('HALVGROVT BRØD 700G')))).toEqual({ price: 33.6, perUnit: 33.6 })
    // prezzo forse già ribassato: fuori
    expect(comparablePrice(row('NYPOTET 1 KG GULE'), voceFor(row('NYPOTET 1 KG GULE')))).toBeNull()
    expect(voceFor(row('YES OPPVASKTABLETTER 70')).name).toBe('Pastiglie lavastoviglie')
  })
})

describe('import nel database', () => {
  it('crea voci, prezzi e abbinamenti, e non duplica se rilanciato', async () => {
    const ds = memorySource()
    const chains = new Set((await ds.listChains()).map((c) => c.id))
    const plan = planPriceImport(parsed, chains)
    expect(plan.skippedStores.sort()).toEqual(['IKEA', 'Rusta'])

    const first = await importPriceHistory(ds, plan)
    expect(first.prices).toBeGreaterThan(10)
    expect(first.mappings).toBe(plan.rows.length - (plan.rows.length - new Set(plan.rows.map((r) => `${r.row.chainId}|${r.row.rawName}`)).size))

    const items = await ds.listItems()
    const macinato = items.find((i) => i.name === 'Macinato')!
    const current = await ds.listCurrentPrices(macinato.id)
    const rema = current.find((c) => c.chain_id === 'rema')!
    expect(rema.source).toBe('receipt')
    expect(rema.observed_at).toBe('2026-12-02') // il più recente: KJØTTDEIG 600 G

    // stesso giorno da Bunnpris (spaghetti, tagliatelle, rigatoni): vince la più economica
    const pasta = items.find((i) => i.name === 'Pasta')!
    expect((await ds.listCurrentPrices(pasta.id)).find((c) => c.chain_id === 'bunnpris')?.price_per_unit).toBe(39)

    const m = await ds.findMapping('rema', 'KJØTTDEIG 400G')
    expect(m).toMatchObject({ item_id: macinato.id, unit_size: 0.4, unit: 'kg' })

    const again = await importPriceHistory(ds, plan)
    expect(again.prices).toBe(0)
    expect(again.mappings).toBe(0)
    expect(again.newVoci).toEqual([])
    expect(again.duplicates).toBe(first.prices + first.duplicates)
  })
})
