import { isDemo, supabase, supabaseConfig } from '../lib/supabase'
import { demoSource } from './demo'
import type { DataSource } from './source'
import { supabaseSource } from './supabaseSource'

export type { DataSource, DateRange, NewLine, NewMerchantRule, NewPayment, NewReceipt, PaymentPatch } from './source'
export * from './types'

let current: Promise<DataSource> | null = null

/** La sorgente dati dell'app: Supabase se configurato, altrimenti dati di prova in memoria. */
export function getData(): Promise<DataSource> {
  current ??= isDemo ? demoSource() : Promise.resolve(withBasePrices(supabaseSource(supabase!, supabaseConfig)))
  return current
}

/**
 * I prezzi correnti con in più i prezzi base della repo dove manca un tuo prezzo
 * (src/domain/prices/basePrices.ts). Non in demo: lì i prezzi sono già inventati.
 */
export function withBasePrices(ds: DataSource): DataSource {
  const wrapped: DataSource = Object.create(ds)
  wrapped.listCurrentPrices = async (itemId) => {
    const { loadBasePrices, mergeBasePrices } = await import('../domain/prices/basePrices')
    const [current, base] = await Promise.all([ds.listCurrentPrices(itemId), loadBasePrices()])
    if (!base.length) return current
    return mergeBasePrices(current, await ds.listItems(), base, { itemId })
  }
  return wrapped
}
