import { getData, type MerchantRule, type Payment, type Receipt, type RecurringPayment, type UserSettings } from '../../data'
import type { MoneyCategory } from '../../domain/money/categories'
import { monthRange, monthTotals, type MonthRange, type MonthTotals } from '../../domain/money/totals'
import { useAsync } from '../../ui/hooks'
import { loadBudgetSetup, syncRecurring } from './useSoldi'

export interface MonthSummary extends MonthTotals { month: MonthRange }

export interface SoldiHistory {
  /** Dal mese più vecchio a questo. */
  months: MonthSummary[]
  payments: Payment[]
  receipts: Receipt[]
  rules: MerchantRule[]
  settings: UserSettings
  categories: MoneyCategory[]
  recurring: RecurringPayment[]
  chainName: (id?: string | null) => string
  now: Date
}

/** Gli ultimi `count` mesi (questo compreso), per Statistiche, dettaglio categoria e budget suggeriti. */
export async function loadHistory(count = 12, now = new Date()): Promise<SoldiHistory> {
  const ds = await getData()
  const settings = await ds.getSettings()
  const setup = await loadBudgetSetup(ds, settings)
  await syncRecurring(ds, setup.recurring, now)
  const from = monthRange(now, -(count - 1)).start.toISOString()
  const to = monthRange(now, 0).end.toISOString()
  const [payments, receipts, rules, chains] = await Promise.all([
    ds.listPayments({ from, to }), ds.listReceipts({ from, to }), ds.listMerchantRules(), ds.listChains(),
  ])
  const months: MonthSummary[] = []
  for (let i = count - 1; i >= 0; i--) {
    const month = monthRange(now, -i)
    months.push({ month, ...monthTotals(payments, receipts, rules, month) })
  }
  const chainById = new Map(chains.map((c) => [c.id, c.name]))
  return {
    months, payments, receipts, rules, settings, categories: setup.categories, recurring: setup.recurring, now,
    chainName: (id) => (id && chainById.get(id)) || 'Altro',
  }
}

export function useHistory(count = 12) {
  return useAsync(() => loadHistory(count), [count])
}
