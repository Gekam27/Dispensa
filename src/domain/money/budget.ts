// Il budget del mese è UNO: un totale e, dentro, le buste per categoria.
// La busta Spesa è il budget della spesa al supermercato (lo stesso numero di Home e Prezzi).
import type { UserSettings } from '../../data/types'
import type { MoneyCategory } from './categories'

export interface BudgetPlan {
  /** Budget totale del mese: quello scritto da te, altrimenti la somma delle buste (null = nessun budget). */
  total: number | null
  /** Vero se il totale l'hai scritto tu (non è la somma delle buste). */
  explicit: boolean
  /** Somma delle buste di spesa. */
  assigned: number
  /** Totale meno buste: soldi non ancora in una busta (negativo = buste oltre il totale). */
  unassigned: number
}

export function budgetPlan(cats: MoneyCategory[], settings: Pick<UserSettings, 'total_budget'>): BudgetPlan {
  const assigned = Math.round(cats.filter((c) => c.kind === 'expense' && !c.hidden).reduce((s, c) => s + (c.budget ?? 0), 0) * 100) / 100
  const explicit = settings.total_budget != null && settings.total_budget > 0
  const total = explicit ? settings.total_budget : assigned > 0 ? assigned : null
  return { total, explicit, assigned, unassigned: total == null ? 0 : Math.round((total - assigned) * 100) / 100 }
}

/** Budget suggerito per una categoria: la media degli ultimi mesi, arrotondata a 50 kr (null se non hai speso niente). */
export function suggestBudget(monthly: number[]): number | null {
  const vals = monthly.filter((v) => v > 0)
  if (!vals.length) return null
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length
  return Math.max(50, Math.ceil(avg / 50) * 50)
}
