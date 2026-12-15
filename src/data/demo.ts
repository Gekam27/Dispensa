import { memorySource } from './memorySource'
import type { DataSource } from './source'
import { parseSize } from '../domain/units'

/** Dati di prova per vedere l'app senza Supabase (npm run dev senza .env). */
export async function demoSource(): Promise<DataSource> {
  const ds = memorySource()
  const mk = (name: string, category_id: string, unit: 'kg' | 'l' | 'pz') =>
    ds.saveItem({ name, category_id, unit, search_terms: [], archived: false })
  const [macinato, latte, riso, banane] = await Promise.all([
    mk('Macinato', 'carne', 'kg'), mk('Latte', 'latticini', 'l'), mk('Riso', 'pasta-riso', 'kg'), mk('Banane', 'frutta-verdura', 'kg'),
  ])
  const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
  const line = (raw_name: string, item_id: string, line_total: number, quantity = 1, is_pant = false) => ({
    raw_name, item_id, product_id: null, quantity, unit_size: parseSize(raw_name)?.size ?? null,
    unit: parseSize(raw_name)?.unit ?? null, line_total, is_pant,
  })
  await ds.saveReceipt({ chain_id: 'rema', purchased_at: day(2), total: 112.4}, [
    line('KJØTTDEIG 400G', macinato.id, 49.9), line('LETTMELK 1L', latte.id, 22.5), line('JASMINRIS 1KG', riso.id, 37), line('PANT', latte.id, 3, 1, true),
  ])
  await ds.saveReceipt({ chain_id: 'kiwi', purchased_at: day(9), total: 81.3}, [
    line('KJØTTDEIG 400G', macinato.id, 54.9), line('BANANER', banane.id, 26.4, 1.2),
  ])
  await ds.saveLoyalty('trumf', 1)
  await ds.saveSettings({ monthly_budget: 3000 })
  return ds
}
