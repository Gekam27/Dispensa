import { getData, type Chain, type MerchantRule, type Payment, type Receipt, type UserSettings } from '../../data'
import { planMatches, type MatchPlan } from '../../domain/money/match'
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
  /** Scontrini con più pagamenti possibili: da scegliere. */
  matches: MatchPlan
  chainName: (id?: string | null) => string
}

/** Dati del mese (offset 0 = questo mese). Gli abbinamenti sicuri scontrino-pagamento si fanno qui da soli. */
export function useSoldi(offset: number) {
  return useAsync(() => loadSoldi(offset), [offset])
}

export async function loadSoldi(offset: number, now = new Date()): Promise<SoldiData> {
  const ds = await getData()
  const month = monthRange(now, offset)
  // ±2 giorni attorno al mese: per abbinare anche le spese a cavallo di mezzanotte del primo/ultimo giorno.
  const range = { from: new Date(month.start.getTime() - 2 * 86_400_000).toISOString(), to: new Date(month.end.getTime() + 2 * 86_400_000).toISOString() }
  const [payments0, receipts, rules, settings, chains] = await Promise.all([
    ds.listPayments(range), ds.listReceipts(range), ds.listMerchantRules(), ds.getSettings(), ds.listChains(),
  ])
  let payments = payments0
  const plan = await linkAll(ds, receipts, payments, rules)
  if (plan.auto.length) payments = await ds.listPayments(range)
  const chainById = new Map(chains.map((c) => [c.id, c.name]))
  return {
    month, payments, receipts, rules, settings, chains,
    totals: monthTotals(payments, receipts, rules, month),
    matches: plan.auto.length ? planMatches(receipts, payments, rules) : plan,
    chainName: (id) => (id && chainById.get(id)) || 'Altro',
  }
}
