import { addDemoHistory } from './demoHistory'
import { memorySource } from './memorySource'
import type { DataSource } from './source'

/** Dati di prova per vedere l'app senza Supabase (npm run dev senza .env). */
export async function demoSource(): Promise<DataSource> {
  const ds = memorySource()
  await addDemoHistory(ds)
  await ds.saveLoyalty('trumf', 1)
  await ds.saveSettings({ monthly_budget: 4000 })
  return ds
}
