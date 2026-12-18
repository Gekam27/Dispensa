import { getData, type Chain, type MerchantRule, type Payment, type Receipt, type RecurringPayment, type UserSettings } from '../../data'
import type { DataSource } from '../../data/source'
import { DEFAULT_CATEGORIES, resolveCategories, type MoneyCategory } from '../../domain/money/categories'
import { planMatches, type MatchPlan } from '../../domain/money/match'
import { dueOccurrences } from '../../domain/money/recurring'
import { monthRange, monthTotals, type MonthRange, type MonthTotals } from '../../domain/money/totals'
import { useAsync } from '../../ui/hooks'
import { linkAll } from './link'

export interface SoldiData {
  month: MonthRange
  payments: Payment[]
  receipts: Receipt[]
  rules: MerchantRule[]
  settings: UserSettings
  chains: Chain[]
  totals: MonthTotals
  /** Le tue categorie (base + modifiche + create da te), in ordine. */
  categories: MoneyCategory[]
  recurring: RecurringPayment[]
  /** Scontrini con più pagamenti possibili: da scegliere. */
  matches: MatchPlan
  chainName: (id?: string | null) => string
  /** Vero se manca la migrazione 0010 (categorie e spese fisse non si possono ancora salvare). */
  needsBudgetMigration: boolean
}

/** Dati del mese (offset 0 = questo mese). Gli abbinamenti sicuri scontrino-pagamento si fanno qui da soli. */
export function useSoldi(offset: number) {
  return useAsync(() => loadSoldi(offset), [offset])
}

/** Categorie e spese fisse; prima della migrazione 0010 le categorie di base e nessuna fissa. */
export async function loadBudgetSetup(ds: DataSource, settings: UserSettings) {
  try {
    const [rows, recurring] = await Promise.all([ds.listMoneyCategories(), ds.listRecurring()])
    return { categories: resolveCategories(rows, settings), recurring, needsBudgetMigration: false }
  } catch {
    return { categories: resolveCategories([], settings), recurring: [] as RecurringPayment[], needsBudgetMigration: true }
  }
}

/** Crea i movimenti delle spese fisse arrivate al loro giorno. Non fa mai fallire il caricamento. */
export async function syncRecurring(ds: DataSource, recurring: RecurringPayment[], now = new Date()) {
  const due = dueOccurrences(recurring, now)
  if (!due.length) return 0
  try {
    return await ds.addRecurringOccurrences(due)
  } catch {
    return 0
  }
}

export async function loadSoldi(offset: number, now = new Date()): Promise<SoldiData> {
  const ds = await getData()
  const month = monthRange(now, offset)
  // ±2 giorni attorno al mese: per abbinare anche le spese a cavallo di mezzanotte del primo/ultimo giorno.
  const range = { from: new Date(month.start.getTime() - 2 * 86_400_000).toISOString(), to: new Date(month.end.getTime() + 2 * 86_400_000).toISOString() }
  const settings = await ds.getSettings()
  const setup = await loadBudgetSetup(ds, settings)
  await syncRecurring(ds, setup.recurring, now)
  const [payments0, receipts, rules, chains] = await Promise.all([
    ds.listPayments(range), ds.listReceipts(range), ds.listMerchantRules(), ds.listChains(),
  ])
  let payments = payments0
  const plan = await linkAll(ds, receipts, payments, rules)
  if (plan.auto.length) payments = await ds.listPayments(range)
  const chainById = new Map(chains.map((c) => [c.id, c.name]))
  return {
    month, payments, receipts, rules, settings, chains, ...setup,
    totals: monthTotals(payments, receipts, rules, month),
    matches: plan.auto.length ? planMatches(receipts, payments, rules) : plan,
    chainName: (id) => (id && chainById.get(id)) || 'Altro',
  }
}

export { DEFAULT_CATEGORIES }
