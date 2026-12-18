import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getData } from '../../data'
import { simbolo } from '../../domain/currency'
import { formatSoldi } from '../../domain/money'
import { budgetPlan, suggestBudget } from '../../domain/money/budget'
import type { MoneyCategory } from '../../domain/money/categories'
import { monthlyFixed } from '../../domain/money/recurring'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { MigrationNote } from './SoldiPage'
import { loadHistory, type SoldiHistory } from './useHistory'
import { useAsync } from '../../ui/hooks'
import './soldi.css'
import { CatIcon } from '../../ui/ink'

const num = (v: string) => {
  const n = Number(v.replace(/\s/g, '').replace(',', '.'))
  return v.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100
}
const show = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

/**
 * Soldi › Budget: il budget del mese (tutte le spese) e, dentro, una busta per categoria.
 * La busta Spesa è il budget della spesa al supermercato: appartiene alla parte Spesa (Home) e qui si vede soltanto.
 */
export function BudgetPage() {
  const { data, error } = useAsync(async () => {
    const h = await loadHistory(4)
    return { h, needsMigration: await (await getData()).listMoneyCategories().then(() => false, () => true) }
  }, [])
  return (
    <section className="page stack">
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1>Budget del mese</h1></div>
      {error && <p className="error" role="alert">Non riesco a caricare il budget: {error.message}</p>}
      {!data && !error && <p className="muted">Carico…</p>}
      {data && <BudgetForm h={data.h} needsMigration={data.needsMigration} />}
    </section>
  )
}

function BudgetForm({ h, needsMigration }: { h: SoldiHistory; needsMigration: boolean }) {
  const navigate = useNavigate()
  const expense = h.categories.filter((c) => c.kind === 'expense' && !c.hidden)
  const [total, setTotal] = useState(show(h.settings.total_budget))
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(expense.map((c) => [c.id, show(c.budget)])))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // Media degli ultimi 3 mesi chiusi, per i suggerimenti.
  const avg = useMemo(() => {
    const closed = h.months.slice(0, -1).slice(-3)
    return Object.fromEntries(expense.map((c) => [c.id, suggestBudget(closed.map((m) => m.byCategory[c.id] ?? 0))]))
  }, [h]) // eslint-disable-line react-hooks/exhaustive-deps
  const fixed = monthlyFixed(h.recurring)

  const draft: MoneyCategory[] = expense.map((c) => (c.id === 'spesa' ? c : { ...c, budget: num(values[c.id] ?? '') }))
  const plan = budgetPlan(draft, { total_budget: num(total) })
  const usual = h.months.slice(0, -1).slice(-3).filter((m) => m.total > 0)
  const usualTotal = usual.length ? usual.reduce((s, m) => s + m.total, 0) / usual.length : null

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      const ds = await getData()
      await ds.saveSettings({ total_budget: num(total) })
      if (!needsMigration) {
        await ds.saveMoneyCategories(expense.filter((c) => c.id !== 'spesa').map((c) => ({
          id: c.id, label: c.label, icon: c.icon, kind: c.kind, position: c.position, hidden: c.hidden, custom: c.custom, budget: num(values[c.id] ?? ''),
        })))
      }
      invalidateDashboard()
      navigate('/soldi', { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <MigrationNote show={needsMigration} />
      <div className="card stack">
        <h2>Quanto vuoi spendere al mese?</h2>
        <p className="muted small">Tutte le spese del mese di calendario: affitto, bollette, spesa, uscite, trasporti… Lascialo vuoto e il budget sarà la somma delle buste.</p>
        <label className="field">Budget totale ({simbolo('soldi')})
          <input inputMode="decimal" placeholder={plan.assigned ? `somma delle buste: ${show(plan.assigned)}` : 'es. 12000'} value={total} onChange={(e) => setTotal(e.target.value)} />
        </label>
        {usualTotal != null && <p className="muted small">Negli ultimi mesi hai speso in media {formatSoldi(usualTotal)} al mese.</p>}
        {fixed.expense > 0 && <p className="muted small">Le spese fisse da sole fanno {formatSoldi(fixed.expense)} al mese.</p>}
      </div>

      <div className="card stack">
        <div className="d-row"><h2>Buste</h2><Link className="d-link" to="/soldi/categorie">Categorie</Link></div>
        <p className="muted small">Quanto al mese per ogni categoria. Una busta vuota vuol dire «nessun limite».</p>
        <ul className="s-budget-list">
          {expense.map((c) => (
            <li key={c.id}>
              <span className="s-ico" aria-hidden="true"><CatIcon icon={c.icon} label={c.label} /></span>
              {c.id === 'spesa' ? (
                <span className="grow">
                  <b>{c.label}</b>
                  <span className="muted small s-budget-hint">
                    {c.budget ? `${formatSoldi(c.budget)} · ` : ''}è il budget della spesa: si imposta dalla <Link to="/">Home</Link>
                  </span>
                </span>
              ) : (
                <label className="grow s-budget-field">
                  <span><b>{c.label}</b>{avg[c.id] != null && !values[c.id] && (
                    <button type="button" className="d-link s-suggest" onClick={() => setValues((v) => ({ ...v, [c.id]: show(avg[c.id]) }))}>
                      di solito ~{formatSoldi(avg[c.id]!)}: usa
                    </button>
                  )}</span>
                  <input inputMode="decimal" placeholder="—" aria-label={`Budget ${c.label} (${simbolo('soldi')})`} value={values[c.id] ?? ''} disabled={needsMigration}
                    onChange={(e) => setValues((v) => ({ ...v, [c.id]: e.target.value }))} />
                </label>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="card s-budget-sum" aria-live="polite">
        <div><small>Nelle buste</small><b>{formatSoldi(plan.assigned)}</b></div>
        <div><small>Budget totale</small><b>{plan.total ? formatSoldi(plan.total) : '—'}</b></div>
        <div className={plan.unassigned < 0 ? 'd-bad' : ''}><small>{plan.unassigned < 0 ? 'Oltre il totale' : 'Fuori dalle buste'}</small><b>{formatSoldi(Math.abs(plan.unassigned))}</b></div>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>Salva il budget</button>
    </>
  )
}
