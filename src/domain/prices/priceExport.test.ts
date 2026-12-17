import { describe, expect, it } from 'vitest'
import { memorySource } from '../../data/memorySource'
import { withBasePrices } from '../../data'
import report from './fixtures/resoconto-esempio.md?raw'
import { baseMarkdown, mergeBasePrices, parseBasePrices } from './basePrices'
import { buildPriceExport } from './priceExport'
import { importPriceHistory, parsePriceReport, planPriceImport } from './priceHistory'

async function loaded() {
  const ds = memorySource()
  const chains = new Set((await ds.listChains()).map((c) => c.id))
  await importPriceHistory(ds, planPriceImport(parsePriceReport(report), chains))
  return ds
}

async function exportOf(ds: Awaited<ReturnType<typeof loaded>>) {
  const [items, chains, current] = await Promise.all([ds.listItems(), ds.listChains(), ds.listCurrentPrices()])
  return buildPriceExport(items, chains, current, '2026-12-17')
}

describe('esporta prezzi', () => {
  it('una riga per voce e catena, con l\'ultimo prezzo', async () => {
    const ds = await loaded()
    const { markdown, rows } = await exportOf(ds)
    expect(rows).toBe((await ds.listCurrentPrices()).length)
    expect(markdown).toContain('## Rema 1000')
    // Macinato da Rema: solo il più recente (02/12), non i precedenti
    expect(markdown).toContain('| Macinato |  | 190,00 kr/kg | 0,6 kg a 114,00 kr | 02/12/2026 | categoria: carne |')
    expect(markdown).not.toContain('10/11/2026')
    expect(markdown).toContain('| Uova |  | 3,30 kr/pz |')
  })

  it('il file esportato ricrea tutto in un database vuoto, e rilanciato salta i doppioni', async () => {
    const before = await loaded()
    const { markdown } = await exportOf(before)

    const ds = memorySource()
    const chains = new Set((await ds.listChains()).map((c) => c.id))
    const plan = planPriceImport(parsePriceReport(markdown), chains)
    expect(plan.skippedStores).toEqual([])
    const first = await importPriceHistory(ds, plan)
    expect(first.prices).toBe(plan.rows.length)
    expect(first.mappings).toBe(0)

    const strip = (xs: { chain_id: string; item_id: string; price_per_unit: number; observed_at: string; price: number }[], names: Map<string, string>) =>
      xs.map((p) => `${names.get(p.item_id)}|${p.chain_id}|${p.price_per_unit}|${p.price}|${p.observed_at}`).sort()
    const namesOf = async (d: typeof ds) => new Map((await d.listItems()).map((i) => [i.id, i.name]))
    expect(strip(await ds.listCurrentPrices(), await namesOf(ds))).toEqual(strip(await before.listCurrentPrices(), await namesOf(before)))
    const uova = (await ds.listItems()).find((i) => i.name === 'Uova')!
    expect(uova).toMatchObject({ unit: 'pz', category_id: 'latticini' })

    const again = await importPriceHistory(ds, plan)
    expect(again).toMatchObject({ prices: 0, duplicates: first.prices, newVoci: [] })
  })

  it('Oda e le catene senza regola sullo scontrino tornano alla loro catena', () => {
    const md = buildPriceExport(
      [{ id: 'i', name: 'Latte', unit: 'l', category_id: 'latticini', archived: false }],
      [{ id: 'oda', name: 'Oda', sort: 1 }],
      [{ item_id: 'i', chain_id: 'oda', price: 20, price_per_unit: 20, source: 'receipt', observed_at: '2026-12-01' }],
    ).markdown
    expect(parsePriceReport(md).rows[0]).toMatchObject({ chainId: 'oda', product: 'Latte', date: '2026-12-01', category: 'latticini' })
  })

  it('esporta solo i prezzi tuoi, non Kassalapp', () => {
    const r = buildPriceExport(
      [{ id: 'i', name: 'Latte', unit: 'l', category_id: 'latticini', archived: false }],
      [{ id: 'kiwi', name: 'Kiwi', sort: 1 }],
      [{ item_id: 'i', chain_id: 'kiwi', price: 20, price_per_unit: 20, source: 'api', observed_at: '2026-12-01' }],
    )
    expect(r.rows).toBe(0)
  })
})

describe('prezzi base anonimi', () => {
  it('dal file esportato restano voce, catena, prezzo e mese: niente giorni, nomi o confezioni', async () => {
    const { markdown } = await exportOf(await loaded())
    const base = baseMarkdown(parseBasePrices(markdown))
    expect(base).toContain('| Macinato |  | 190,00 kr/kg |  | 12/2026 | categoria: carne |')
    expect(base).not.toMatch(/\d\d\/\d\d\/20\d\d/)
    expect(base).not.toMatch(/ a \d/)
    // stesso formato: si rilegge uguale
    expect(parseBasePrices(base)).toEqual(parseBasePrices(markdown))
  })

  it('dal resoconto dei vecchi scontrini: tolti nomi sullo scontrino, negozi non catene e prezzi dubbi', () => {
    const base = baseMarkdown(parseBasePrices(report))
    expect(base).not.toMatch(/KJØTTDEIG|IKEA|Rusta|ribassato/)
    expect(base).not.toContain('Patate')
    expect(base).toContain('## Bunnpris')
  })

  const items = [{ id: 'm', user_id: 'u', name: 'Macinato', unit: 'kg' as const }, { id: 'l', user_id: 'u', name: 'Latte', unit: 'l' as const }]
  const base = parseBasePrices(`# x\n\n## Kiwi\n\n| Prodotto | Nome sullo scontrino | Prezzo | Confezione | Visto il | Note |\n|---|---|---|---|---|---|
| Macinato |  | 150,00 kr/kg |  | 11/2026 | categoria: carne |
| Latte |  | 20,00 kr/kg |  | 11/2026 | categoria: latticini |
`)

  it('riempie solo i buchi: lo scontrino vince, Kassalapp recente vince, Kassalapp vecchio no', () => {
    const today = '2026-12-17'
    expect(mergeBasePrices([], items, base, { today })).toMatchObject([{ item_id: 'm', chain_id: 'kiwi', price_per_unit: 150, source: 'base', observed_at: '2026-11-01' }])
    const receipt = { item_id: 'm', chain_id: 'kiwi', price: 60, price_per_unit: 170, source: 'receipt' as const, observed_at: '2026-01-01' }
    expect(mergeBasePrices([receipt], items, base, { today })).toEqual([receipt])
    const api = { ...receipt, source: 'api' as const, observed_at: '2026-12-10' }
    expect(mergeBasePrices([api], items, base, { today })).toEqual([api])
    expect(mergeBasePrices([{ ...api, observed_at: '2026-10-01' }], items, base, { today })[0].source).toBe('base')
    // unità diversa (Latte a litri, base a kg): niente
    expect(mergeBasePrices([], items, base, { today }).some((p) => p.item_id === 'l')).toBe(false)
    // filtro per voce
    expect(mergeBasePrices([], items, base, { today, itemId: 'l' })).toEqual([])
  })

  it('la sorgente dati aggiunge i prezzi base senza toccare il resto', async () => {
    const ds = withBasePrices(memorySource())
    expect(ds.kind).toBe('memory')
    expect(await ds.listCurrentPrices()).toEqual([])
    expect((await ds.listChains()).length).toBeGreaterThan(5)
  })
})
