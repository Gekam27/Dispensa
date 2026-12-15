// Dati di "Vero sconto?", controllo cassa e tassa della domenica: tabelle della migrazione 0005
// (product_price_history, size_changes, stores). Con Supabase le legge da lì; in modalità demo
// inventa uno storico realistico, così le schermate hanno qualcosa da mostrare.

import { getData, type Item, type Product } from '../../data'
import { supabase } from '../../lib/supabase'
import type { ShelfPoint } from '../../domain/savings/checkout'
import type { SizeChange } from '../../domain/savings/shrink'
import type { StoreInfo } from '../../domain/savings/sundayTax'

export type SavingsProduct = Pick<Product, 'id' | 'item_id' | 'name' | 'brand' | 'unit_size' | 'unit' | 'is_store_brand'>

export interface SavingsData {
  products: SavingsProduct[]
  /** Punti di cambio prezzo per prodotto e catena (ultimi ~150 giorni). */
  history: ShelfPoint[]
  sizeChanges: SizeChange[]
  stores: StoreInfo[]
}

const num = (v: unknown) => (v == null ? null : Number(v))

/** Legge tutte le righe di una tabella a pagine da 1000 (il limite di PostgREST). */
async function all<T>(table: string, columns: string, order: string): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table).select(columns).order(order).range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < 1000) return out
  }
}

let cache: Promise<SavingsData> | null = null

export function loadSavingsData(): Promise<SavingsData> {
  cache ??= (supabase ? fromSupabase() : fromDemo()).catch((e) => {
    cache = null
    throw e
  })
  return cache
}

async function fromSupabase(): Promise<SavingsData> {
  const ds = await getData()
  const [products, history, changes, stores] = await Promise.all([
    ds.listProducts(),
    all<ShelfPoint>('product_price_history', 'product_id,chain_id,day,price', 'day'),
    all<SizeChange>('size_changes', 'product_id,old_size,new_size,unit,price_before,price_after,detected_at', 'detected_at'),
    all<StoreInfo>('stores', 'id,chain_id,name,address,opening_hours', 'name'),
  ])
  return {
    products,
    history: history.map((h) => ({ ...h, price: Number(h.price) })),
    sizeChanges: changes.map((c) => ({
      ...c, old_size: Number(c.old_size), new_size: Number(c.new_size), price_before: num(c.price_before), price_after: num(c.price_after),
    })),
    stores,
  }
}

// ───────────── Demo ─────────────

const DAY = 86_400_000
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10)

/** [voce demo, nome, marca, formato, catena, storia: [giorni fa, prezzo][]] */
type DemoSpec = [string, string, string, number, string, [number, number][]]
const DEMO: DemoSpec[] = [
  // finto sconto: alzato tre settimane fa, ora "scontato" al prezzo di sempre
  ['Caffè', 'Friele Frokost Filtermalt 250g', 'Friele', 0.25, 'rema', [[120, 59.9], [24, 74.9], [4, 59.9]]],
  // sconto vero
  ["Olio d'oliva", 'Ybarra Extra Virgin 0,5l', 'Ybarra', 0.5, 'kiwi', [[120, 89.9], [70, 92.9], [6, 69.9]]],
  // minimo di 90 giorni
  ['Pasta', 'Barilla Spaghetti n.5 1kg', 'Barilla', 1, 'coop-extra', [[120, 32.9], [50, 29.9], [35, 32.9], [3, 27.9]]],
  // rincaro
  ['Burro', 'Tine Meierismør 500g', 'Tine', 0.5, 'meny', [[120, 54.9], [9, 64.9]]],
  // finto sconto in un'altra catena
  ['Formaggio', 'Norvegia 500g', 'Tine', 0.5, 'kiwi', [[120, 69.9], [30, 84.9], [8, 72.9]]],
  // normale, usato dal controllo cassa (il caffè più caro della Rema costa ~60 kr)
  ['Caffè', 'Evergood Classic Filtermalt 250g', 'Evergood', 0.25, 'rema', [[120, 57.9]]],
  ['Riso', 'Toro Jasminris 1kg', 'Toro', 1, 'rema', [[120, 33.9], [40, 31.9]]],
]

async function fromDemo(): Promise<SavingsData> {
  const ds = await getData()
  const items = await ds.listItems()
  const byName = new Map<string, Item>(items.map((i) => [i.name, i]))
  const now = Date.now()
  const products: SavingsProduct[] = []
  const history: ShelfPoint[] = []
  DEMO.forEach(([itemName, name, brand, size, chain, points], n) => {
    const item = byName.get(itemName)
    if (!item) return
    const id = `demo-prodotto-${n}`
    products.push({ id, item_id: item.id, name, brand, unit_size: size, unit: item.unit, is_store_brand: false })
    for (const [ago, price] of points) history.push({ product_id: id, chain_id: chain, day: isoDay(now - ago * DAY), price })
  })
  const shrunk = products.find((p) => p.name.startsWith('Friele'))
  const sizeChanges: SizeChange[] = shrunk
    ? [{ product_id: shrunk.id, old_size: 0.25, new_size: 0.225, unit: 'kg', price_before: 59.9, price_after: 59.9, detected_at: isoDay(now - 12 * DAY) }]
    : []
  const week = (o: Partial<Record<string, string | null>>) => ({
    monday: '07:00-23:00', tuesday: '07:00-23:00', wednesday: '07:00-23:00', thursday: '07:00-23:00', friday: '07:00-23:00',
    saturday: '08:00-22:00', sunday: null, ...o,
  })
  const stores: StoreInfo[] = [
    { id: 'd1', chain_id: 'rema', name: 'Rema 1000 (demo)', address: 'Vicino a casa', opening_hours: week({}) },
    { id: 'd2', chain_id: 'kiwi', name: 'Kiwi (demo)', address: '400 m', opening_hours: week({ saturday: '07:00-23:00' }) },
    { id: 'd3', chain_id: 'bunnpris', name: 'Bunnpris (demo)', address: '300 m', opening_hours: week({ sunday: '09:00-23:00' }) },
    { id: 'd4', chain_id: 'coop-prix', name: 'Coop Prix søndagsåpen (demo)', address: '1,2 km', opening_hours: week({ sunday: '10:00-21:00' }) },
    { id: 'd5', chain_id: 'coop-extra', name: 'Coop Extra (demo)', address: '800 m', opening_hours: week({}) },
  ]
  return { products, history, sizeChanges, stores }
}
