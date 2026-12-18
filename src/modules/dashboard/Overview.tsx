import { simbolo } from '../../domain/currency'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getData } from '../../data'
import { monthProjection, paidLessAlerts, paidPoints, rhythmHints, savingsVsUsual, spendOverTime, usualQty } from '../../domain/dashboard'
import { addToList } from '../prices/shoppingList'
import { BarChart } from './charts/BarChart'
import { ago, dayShort, kr, monthLong, perUnit } from './format'
import type { DashData } from './useDashboard'

export function Overview({ d, reload }: { d: DashData; reload: () => void }) {
  const [now] = useState(() => new Date())
  const [editing, setEditing] = useState(false)
  const budget = d.settings.monthly_budget
  const month = spendOverTime(d.lines, 'month', 1, now)[0]
  const { projected, elapsed } = monthProjection(month.total, now)
  const status = !budget ? 'none' : month.total > budget ? 'over' : projected > budget ? 'warn' : 'ok'
  const weeks = spendOverTime(d.lines, 'week', 8, now)
  const alerts = paidLessAlerts(paidPoints(d.lines), now).slice(0, 4)
  const hints = rhythmHints(d.lines, now).slice(0, 6)
  const cheapestByItem = cheapestReceiptChain(d)
  const navigate = useNavigate()
  const monthSave = savingsVsUsual(d.lines, month.start, month.end)
  const allSave = savingsVsUsual(d.lines, new Date(0), new Date(now.getTime() + 86_400_000))

  function hintsToList() {
    addToList(hints.flatMap((h) => {
      const it = d.item(h.item_id)
      return it ? [{ itemId: it.id, qty: usualQty(d.lines, it.id, it.unit) ?? 1 }] : []
    }))
    navigate('/prezzi')
  }

  async function saveBudget(v: string) {
    const n = Number(v.replace(',', '.'))
    await (await getData()).saveSettings({ monthly_budget: v.trim() && n > 0 ? n : null })
    setEditing(false)
    reload()
  }

  return (
    <>
      <section className="card">
        <div className="d-row">
          <h2>Spesa di {monthLong(month.start)}</h2>
          <button className="d-link" onClick={() => setEditing((e) => !e)}>{editing ? 'Annulla' : budget ? 'Modifica' : 'Imposta'}</button>
        </div>
        {editing && (
          <form className="d-budget-edit" onSubmit={(e) => { e.preventDefault(); saveBudget(new FormData(e.currentTarget).get('b') as string) }}>
            <label className="field">Budget della spesa al mese ({simbolo('spesa')})
              <input name="b" inputMode="decimal" defaultValue={budget ?? ''} autoFocus />
            </label>
            <button className="btn btn-primary">Salva</button>
          </form>
        )}
        <div className="d-hero">{kr(month.total)} {budget ? <span className="muted">di {kr(budget)}</span> : null}</div>
        {budget ? (
          <>
            <div className={`d-budget ${status}`} role="meter" aria-valuenow={Math.round(month.total)} aria-valuemin={0} aria-valuemax={budget} aria-label="Spesa del mese rispetto al budget">
              <div className="d-budget-fill" style={{ width: `${Math.min(100, (month.total / budget) * 100)}%` }} />
              <div className="d-budget-today" style={{ left: `${elapsed * 100}%` }} title="Dove dovresti essere oggi" />
            </div>
            <p className="d-status small">
              {status === 'over' && <>⛔ Budget superato di {kr(month.total - budget)}</>}
              {status === 'warn' && <>⚠️ Di questo passo arrivi a {kr(projected)} a fine mese</>}
              {status === 'ok' && <>✅ In linea: previsione a fine mese {kr(projected)}</>}
              <span className="muted"> · restano {kr(Math.max(0, budget - month.total))}</span>
            </p>
          </>
        ) : <p className="muted small">Previsione a fine mese: {kr(projected)}. Imposta un budget per vedere la barra.</p>}
      </section>

      {allSave.compared > 0 && (
        <section className="card" aria-labelledby="d-save">
          <h2 id="d-save">Risparmiato con Dispensa</h2>
          <div className="d-hero">{kr(monthSave.saved - monthSave.overpaid)} <span className="muted">questo mese</span></div>
          <p className="small">
            Rispetto ai prezzi che paghi di solito hai risparmiato <b className="d-good">{kr(monthSave.saved)}</b> dove hai pagato meno
            e speso <b className="d-bad">{kr(monthSave.overpaid)}</b> in più dove hai pagato di più.
          </p>
          <p className="muted small">Da quando usi l'app: {kr(allSave.saved - allSave.overpaid)} su {allSave.compared} articoli confrontati.</p>
        </section>
      )}

      {hints.length > 0 && (
        <section className="card">
          <div className="d-row">
            <h2>Probabilmente ti serve</h2>
            <button className="d-link" onClick={hintsToList}>🛒 Metti in lista</button>
          </div>
          <ul className="d-list">
            {hints.map((h) => {
              const it = d.item(h.item_id)
              const best = cheapestByItem.get(h.item_id)
              return (
                <li key={h.item_id}>
                  <Link to={`/statistiche/voce/${h.item_id}`} className="d-li-link">
                    <div>
                      <b>{it?.name}</b>
                      <div className="muted small">di solito ogni {h.every} giorni · ultimo acquisto {h.since} giorni fa</div>
                    </div>
                    {best && <span className="d-pill">{d.chainName(best)}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {alerts.length > 0 && (
        <section className="card">
          <h2>Potevi pagare meno</h2>
          <ul className="d-list">
            {alerts.map((a) => {
              const it = d.item(a.item_id)!
              return (
                <li key={a.item_id} className="d-alert">
                  <Link to={`/statistiche/voce/${a.item_id}`} className="d-li-link">
                    <div>
                      <b>{it.name}</b>: {perUnit(a.paid.ppu, it.unit)} da {d.chainName(a.paid.chain_id)} ({dayShort(a.paid.t)})
                      <div className="muted small">{cap(ago(a.better.t))} da {d.chainName(a.better.chain_id)} l'hai pagato {perUnit(a.better.ppu, it.unit)} (−{Math.round(a.saving * 100)}%)</div>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="d-row">
          <h2>Ultime 8 settimane</h2>
          <Link className="d-link" to="/statistiche/spesa">Dettagli</Link>
        </div>
        <BarChart format={kr} selected={weeks[weeks.length - 1].start.toISOString()}
          bars={weeks.map((w) => ({ key: w.start.toISOString(), label: dayShort(w.start), value: w.total, tip: `Settimana dal ${dayShort(w.start)}` }))} />
      </section>
    </>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Dove hai pagato meno ogni voce negli ultimi 60 giorni (dai tuoi scontrini). */
function cheapestReceiptChain(d: DashData) {
  const best = new Map<string, { chain: string; ppu: number }>()
  const since = Date.now() - 60 * 86_400_000
  for (const p of paidPoints(d.lines)) {
    if (p.t < since) continue
    const cur = best.get(p.item_id)
    if (!cur || p.ppu < cur.ppu) best.set(p.item_id, { chain: p.chain_id, ppu: p.ppu })
  }
  return new Map([...best].map(([k, v]) => [k, v.chain]))
}
