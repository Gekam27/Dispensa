// Sync giornaliero dei prezzi base: Kassalapp → Supabase (tabella prices, source 'api').
// Gira su GitHub Actions (.github/workflows/sync-prezzi.yml) con la chiave service_role,
// così la chiave Kassalapp non finisce mai nel browser.
//
// Secret: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DISPENSA_USER_ID, KASSAL_API_KEY.
// RIPESCA=1 rifà la ricerca dei prodotti per tutte le voci (di solito solo per le voci nuove).
//
// Quota gratuita: 10.000 chiamate al mese. Ogni giorno serve 1 chiamata ogni 100 prodotti
// (80 voci × 30 prodotti ≈ 24 chiamate), più 1 ricerca per termine per le voci nuove.
//
// Uso locale: node --experimental-strip-types scripts/sync-prezzi.ts

import { KassalClient } from '../src/domain/prices/kassalapp.ts'
import { apiPricesFromBulk, pickCandidates, toItemUnit } from '../src/domain/prices/baseline.ts'
import { isStoreBrand } from '../src/domain/prices/alternatives.ts'
import { historyRows, relevantPairs, sizeChangeRows } from '../src/domain/savings/syncHistory.ts'
import type { Chain, Item, Product } from '../src/data/types.ts'

const env = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Variabile d'ambiente mancante: ${k}`)
  return v
}

const SUPABASE_URL = env('SUPABASE_URL').replace(/\/$/, '')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const USER_ID = env('DISPENSA_USER_ID')

async function db<R>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<R> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
  })
  if (!res.ok) throw new Error(`Supabase ${res.status} su ${path.split('?')[0]}: ${await res.text()}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as R
}

const num = (v: unknown) => (v == null ? null : Number(v))

async function main() {
  const kassal = new KassalClient({ apiKey: env('KASSAL_API_KEY') })
  const mine = `user_id=eq.${encodeURIComponent(USER_ID)}`

  const chains = await db<Pick<Chain, 'id' | 'kassal_code'>[]>('chains?select=id,kassal_code')
  const items = (await db<Pick<Item, 'id' | 'name' | 'unit' | 'search_terms'>[]>(
    `items?select=id,name,unit,search_terms&archived=is.false&${mine}`,
  )).filter((i) => i.search_terms?.length)
  let products = await db<Pick<Product, 'id' | 'item_id' | 'ean' | 'pinned' | 'unit_size' | 'unit'>[]>(
    `products?select=id,item_id,ean,pinned,unit_size,unit&ean=not.is.null&${mine}`,
  )
  const newProductIds = new Set<string>()

  // 1. Ricerca prodotti per le voci che non ne hanno ancora (o per tutte con RIPESCA=1).
  const ripesca = process.env.RIPESCA === '1'
  const knownEans = new Set(products.map((p) => p.ean))
  const withProducts = new Set(products.map((p) => p.item_id))
  for (const item of items) {
    if (withProducts.has(item.id) && !ripesca) continue
    const results = []
    for (const term of item.search_terms) results.push(...(await kassal.searchProducts(term)))
    const fresh = pickCandidates(item, results).filter((c) => !knownEans.has(c.ean))
    if (fresh.length) {
      const created = await db<typeof products>('products?select=id,item_id,ean,pinned,unit_size,unit', {
        method: 'POST',
        prefer: 'return=representation',
        body: JSON.stringify(fresh.map((c) => ({ ...c, user_id: USER_ID, item_id: item.id, is_store_brand: isStoreBrand(c.brand, c.name) }))),
      })
      products = products.concat(created)
      created.forEach((p) => newProductIds.add(p.id))
      fresh.forEach((c) => knownEans.add(c.ean))
    }
    if (fresh.length) console.log(`Una voce: ${fresh.length} prodotti nuovi.`)
  }

  // 2. Prezzi per catena di tutti i prodotti, in blocchi da 100, con lo storico di 90 giorni
  //    (stesse chiamate: prices-bulk lo dà insieme ai prezzi di oggi).
  const { prices: storePrices, history } = await kassal.bulkPricesWithHistory(products.map((p) => p.ean!).filter(Boolean), 90)

  // 3. Prezzo base per voce e catena. Salta quelli già salvati per lo stesso giorno
  //    (per Rema, Kiwi e Coop Kassalapp ripete spesso l'ultimo prezzo noto).
  const rows = apiPricesFromBulk(items, products, storePrices, chains)
  const oldest = rows.reduce((m, r) => (r.observed_at < m ? r.observed_at : m), '9999-12-31')
  const existing = rows.length
    ? await db<{ item_id: string; chain_id: string; observed_at: string }[]>(
        `prices?select=item_id,chain_id,observed_at&source=eq.api&observed_at=gte.${oldest}&${mine}`,
      )
    : []
  const seen = new Set(existing.map((e) => `${e.item_id}|${e.chain_id}|${e.observed_at}`))
  const toInsert = rows.filter((r) => !seen.has(`${r.item_id}|${r.chain_id}|${r.observed_at}`))
  if (toInsert.length) {
    await db('prices', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify(toInsert.map((r) => ({ ...r, user_id: USER_ID, price: num(r.price), price_per_unit: num(r.price_per_unit) }))),
    })
  }

  // 4. Storico per prodotto ("Vero sconto?" e controllo cassa): solo i giorni in cui il prezzo
  //    cambia, per i 5 prodotti più convenienti per voce e catena, i fissati e i comprati.
  const anyHistory = await db<{ day: string }[]>(`product_price_history?select=day&limit=1&${mine}`)
  const bought = await db<{ product_id: string }[]>(`receipt_lines?select=product_id&product_id=not.is.null&${mine}`)
  const allowed = relevantPairs(items, products, storePrices, chains, new Set(bought.map((b) => b.product_id)))
  const histRows = historyRows(history, products, chains, { firstRun: anyHistory.length === 0, fullFor: newProductIds, allowed })
  for (let i = 0; i < histRows.length; i += 1000) {
    await db('product_price_history?on_conflict=user_id,product_id,chain_id,day', {
      method: 'POST',
      prefer: 'return=minimal,resolution=merge-duplicates',
      body: JSON.stringify(histRows.slice(i, i + 1000).map((r) => ({ ...r, user_id: USER_ID }))),
    })
  }
  // Oltre 150 giorni non serve più.
  const cutoff = new Date(Date.now() - 150 * 86_400_000).toISOString().slice(0, 10)
  await db(`product_price_history?day=lt.${cutoff}&${mine}`, { method: 'DELETE', prefer: 'return=minimal' })

  // 5. Confezioni rimpicciolite: stesso EAN, contenuto diverso da quello salvato.
  const changes = sizeChangeRows(products, storePrices, history, toItemUnit)
  for (const c of changes) {
    await db('size_changes?on_conflict=user_id,product_id,detected_at', {
      method: 'POST',
      prefer: 'return=minimal,resolution=ignore-duplicates',
      body: JSON.stringify({ ...c, user_id: USER_ID }),
    })
    await db(`products?id=eq.${c.product_id}&${mine}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ unit_size: c.new_size }) })
  }

  console.log(`Storico: ${histRows.length} righe. Confezioni cambiate: ${changes.length}.`)
  console.log(`Fatto: ${toInsert.length} prezzi nuovi (${rows.length - toInsert.length} già presenti), ${kassal.calls} chiamate a Kassalapp.`)
}

// I log di Actions in una repo pubblica li legge chiunque: niente id, coordinate o dati della dispensa.
main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e)
  console.error(msg
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/-?\d{1,3}\.\d{3,}/g, '<coord>')
    .slice(0, 300))
  process.exit(1)
})
