import { isDemo, supabase } from '../lib/supabase'
import { demoSource } from './demo'
import type { DataSource } from './source'
import { supabaseSource } from './supabaseSource'

export type { DataSource, DateRange, NewLine, NewReceipt } from './source'
export * from './types'

let current: Promise<DataSource> | null = null

/** La sorgente dati dell'app: Supabase se configurato, altrimenti dati di prova in memoria. */
export function getData(): Promise<DataSource> {
  current ??= isDemo ? demoSource() : Promise.resolve(supabaseSource(supabase!))
  return current
}
