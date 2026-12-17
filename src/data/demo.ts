import { addDemoHistory } from './demoHistory'
import { emptyState, memorySource, type MemoryState } from './memorySource'
import type { DataSource } from './source'
import type { Payment } from './types'

/** Dati di prova per vedere l'app senza Supabase (npm run dev senza .env). */
export async function demoSource(): Promise<DataSource> {
  const state = emptyState()
  const ds = memorySource(state)
  await addDemoHistory(ds)
  await ds.saveLoyalty('trumf', 1)
  await ds.saveSettings({ monthly_budget: 4000 })
  await addDemoProducts(ds, state)
  await addDemoKitchen(ds)
  await addDemoPayments(ds, state)
  return ds
}

/**
 * Scheda Soldi: un mese di pagamenti Apple Pay finti (trasporti, caffè, abbonamenti...), uno abbinato a uno
 * scontrino, qualcuno da sistemare. Gli ultimi passano dalla stessa simulazione di ingest_payment del Comando Rapido.
 */
async function addDemoPayments(ds: DataSource, state: MemoryState) {
  await ds.saveSettings({ total_budget: 12000 })
  const now = new Date()
  const at = (day: number, h: number, m = 0) => {
    const d = new Date(now.getFullYear(), now.getMonth(), Math.min(day, now.getDate()), h, m)
    return (d > now ? new Date(now.getTime() - 3_600_000) : d).toISOString()
  }
  const base = { user_id: 'demo-user', card: 'Visa', chain_id: null, note: null, receipt_id: null, token_id: null, dedupe_key: null } as const
  const rows: [string, string, number | null, string, Partial<Payment>?][] = [
    ['SiT Bolig', '4 950,00 kr', 4950, at(1, 9), { category: 'casa', status: 'ok' }],
    ['Telia Norge', '299,00 kr', 299, at(2, 6), { status: 'ok' }],
    ['AtB Mobillett', '1 018,00 kr', 1018, at(2, 8, 12), { status: 'ok' }],
    ['Spotify P2A4F', '69,00 kr', 69, at(3, 4)],
    ['Espresso House Nordre', '58,00 kr', 58, at(4, 10, 40)],
    ['Vitusapotek Solsiden', '129,90 kr', 129.9, at(6, 17, 5)],
    ['Elkjøp Lade', '-499,00 kr', -499, at(7, 12, 30)],
    ['Nova Kino', '145,00 kr', 145, at(8, 20, 10)],
    ['Studentersamfundet', '89,00 kr', 89, at(9, 22, 15)],
    ['Vy', '249,00 kr', 249, at(10, 7, 50)],
    ['FLYTOGET AS', '230,00 kr', 230, at(10, 9, 40)],
    ['Ryanair', '24,99 EUR', null, at(11, 14), { status: 'review', flag: 'amount' }],
    ['Peppes Pizza Trondheim', '389,00 kr', 389, at(12, 19, 30)],
    ['Espresso House Solsiden', '62,00 kr', 62, at(12, 15, 0)],
    ['Espresso House Solsiden', '62,00 kr', 62, at(12, 15, 1), { status: 'review', flag: 'duplicate' }],
  ]
  for (const [merchant, raw, nok, paid_at, extra] of rows) {
    state.payments.push({
      ...base, id: crypto.randomUUID(), source: 'auto', merchant, amount_raw: raw, amount_nok: nok, paid_at, category: null,
      status: 'new', flag: null, created_at: paid_at, ...extra,
    })
  }
  // Una spesa al supermercato con lo scontrino già scansionato: abbinati, contati una volta sola.
  const receipt = (await ds.listReceipts({ from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString() }))[0]
  if (receipt) {
    const chain = { rema: 'REMA 1000 SOLSIDEN', kiwi: 'KIWI 505 BAKKLANDET', 'coop-extra': 'COOP EXTRA MOHOLT' }[receipt.chain_id] ?? receipt.chain_id.toUpperCase()
    state.payments.push({
      ...base, id: crypto.randomUUID(), source: 'auto', merchant: chain, amount_raw: `${receipt.total.toFixed(2).replace('.', ',')} kr`,
      amount_nok: receipt.total, paid_at: new Date(Date.parse(receipt.purchased_at) + 60_000).toISOString(), category: null, status: 'ok', flag: null,
      receipt_id: receipt.id, created_at: receipt.purchased_at,
    })
  }
  // Gli ultimi due arrivano "dal telefono" adesso: stessa strada del Comando Rapido.
  const chiave = await ds.createPaymentKey('iPhone di prova')
  await ds.ingestPayment({ chiave, importo: '42,00 kr', esercente: 'AtB AS', carta: 'Visa', quando: new Date(now.getTime() - 2 * 3_600_000).toISOString() })
  await ds.ingestPayment({ chiave, importo: '35,00 kr', esercente: 'Kaffebrenneriet', carta: 'Visa', quando: new Date(now.getTime() - 40 * 60_000).toISOString() })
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
