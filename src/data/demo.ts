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
