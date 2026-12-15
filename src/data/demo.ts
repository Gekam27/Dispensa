import { addDemoHistory } from './demoHistory'
import { emptyState, memorySource, type MemoryState } from './memorySource'
import type { DataSource } from './source'

/** Dati di prova per vedere l'app senza Supabase (npm run dev senza .env). */
export async function demoSource(): Promise<DataSource> {
  const state = emptyState()
  const ds = memorySource(state)
  await addDemoHistory(ds)
  await ds.saveLoyalty('trumf', 1)
  await ds.saveSettings({ monthly_budget: 4000 })
  await addDemoProducts(ds, state)
  await addDemoKitchen(ds)
  return ds
}

/** Qualche prodotto con prezzo "API", per vedere le alternative più economiche. */
async function addDemoProducts(ds: DataSource, state: MemoryState) {
  const items = await ds.listItems()
  const today = new Date().toISOString().slice(0, 10)
  const demo: [string, string, string, string, number][] = [
    ['Riso', 'First Price Jasminris 1kg', 'First Price', 'kiwi', 0.6],
    ['Pasta', 'REMA 1000 Spaghetti 1kg', 'REMA 1000', 'rema', 0.7],
    ['Caffè', 'Xtra Filtermalt 250g', 'Xtra', 'coop-extra', 0.75],
  ]
  for (const [itemName, name, brand, chain_id, factor] of demo) {
    const item = items.find((i) => i.name === itemName)
    const ref = item && (await ds.listCurrentPrices(item.id)).find((p) => p.source === 'receipt')
    if (!item || !ref) continue
    const id = crypto.randomUUID()
    state.products.push({
      id, user_id: 'demo-user', item_id: item.id, name, brand, ean: null, chain_id, is_store_brand: true,
      unit_size: null, unit: item.unit, external_ref: null, pinned: false, created_at: new Date().toISOString(),
    })
    const ppu = Math.round(ref.price_per_unit * factor * 100) / 100
    await ds.addApiPrices([{ chain_id, item_id: item.id, product_id: id, price: ppu, price_per_unit: ppu, source: 'api',
      observed_at: today, receipt_line_id: null, ean: null, external_ref: null }])
  }
}

/** Cucina: qualche ingrediente italiano con prezzi, e tre cali di prezzo questa settimana per il menu al contrario. */
async function addDemoKitchen(ds: DataSource) {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)
  const row = (chain_id: string, item_id: string, ppu: number, ago: number) =>
    ({ chain_id, item_id, product_id: null, price: ppu, price_per_unit: ppu, source: 'api' as const, observed_at: day(ago), receipt_line_id: null, ean: null, external_ref: null })
  const extra: [string, string, 'kg', string[], number][] = [
    ['Parmigiano', 'latticini', 'kg', ['parmigiano'], 420], ['Grana Padano', 'latticini', 'kg', ['grana padano'], 260],
    ['Mozzarella', 'latticini', 'kg', ['mozzarella'], 125], ['Pelati', 'dispensa', 'kg', ['hakkede tomater'], 24],
    ['Funghi', 'frutta-verdura', 'kg', ['sjampinjong'], 95], ['Zucchine', 'frutta-verdura', 'kg', ['squash'], 62],
  ]
  const rows = []
  for (const [name, category_id, unit, search_terms, base] of extra) {
    const it = await ds.saveItem({ name, category_id, unit, search_terms, archived: false })
    for (const ago of [80, 60, 45, 30, 15, 3]) for (const [chain, m] of [['rema', 1], ['kiwi', 1.02], ['coop-extra', 1.04]] as const)
      rows.push(row(chain, it.id, Math.round(base * m * (ago === 3 && name === 'Funghi' ? 0.78 : 1) * 100) / 100, ago))
  }
  // Cali di questa settimana su voci che esistono già.
  const items = await ds.listItems()
  for (const [name, chain, factor] of [['Macinato', 'kiwi', 0.8], ['Passata', 'rema', 0.82], ['Salmone', 'coop-extra', 0.85]] as const) {
    const it = items.find((x) => x.name === name)
    const cur = it && (await ds.listCurrentPrices(it.id)).sort((a, b) => a.price_per_unit - b.price_per_unit)[0]
    if (it && cur) rows.push(row(chain, it.id, Math.round(cur.price_per_unit * factor * 100) / 100, 1))
  }
  await ds.addApiPrices(rows)
}
