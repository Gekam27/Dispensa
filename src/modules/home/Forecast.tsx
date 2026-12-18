import { simbolo } from '../../domain/currency'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { rhythmHints } from '../../domain/dashboard'
import { evaluateForecasts, forecastAccuracy, suggestAmount } from '../../domain/home'
import { kr } from '../dashboard/format'
import { saveHome, useHome, type HomeData } from './useHome'
import './home.css'

/** Scontrino previsto: stimi la spesa prima di entrare, l'app ti mostra lo scarto quando scansioni lo scontrino. */
export function Forecast() {
  const { data, reload } = useHome()
  return (
    <section className="page">
      <div className="page-head"><Link to="/">‹ Home</Link></div>
      <h1>Scontrino previsto</h1>
      {data ? <ForecastBody d={data} reload={reload} /> : <p className="muted">Carico…</p>}
    </section>
  )
}

function ForecastBody({ d, reload }: { d: HomeData; reload: () => void }) {
  const navigate = useNavigate()
  const [now] = useState(() => new Date())
  const { results, open } = useMemo(() => evaluateForecasts(d.home.forecasts, d.lines), [d])
  const acc = forecastAccuracy(results)
  // Prima le voci che probabilmente ti servono, poi le più comprate.
  const choices = useMemo(() => {
    const hints = rhythmHints(d.lines, now).map((h) => h.item_id)
    const freq = new Map<string, number>()
    for (const l of d.lines) if (l.item_id) freq.set(l.item_id, (freq.get(l.item_id) ?? 0) + 1)
    const rest = [...freq].sort((a, b) => b[1] - a[1]).map(([id]) => id)
    return [...new Set([...hints, ...rest])].slice(0, 24)
  }, [d, now])
  const [planned, setPlanned] = useState<string[]>([])
  const [amount, setAmount] = useState('')
  const [chain, setChain] = useState('')
  const estimate = Math.round(suggestAmount(planned, d.lines))

  async function save() {
    const n = Number(amount.replace(',', '.'))
    if (!(n > 0)) return
    const f = { id: crypto.randomUUID(), created_at: new Date().toISOString(), amount: n, chain_id: chain || null, planned_item_ids: planned }
    await saveHome({ forecasts: [...d.home.forecasts, f].slice(-60) })
    navigate('/')
  }
  async function remove(id: string) {
    await saveHome({ forecasts: d.home.forecasts.filter((f) => f.id !== id) })
    reload()
  }
  const toggle = (id: string) => setPlanned((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return (
    <>
      {open.length > 0 && (
        <div className="card stack">
          <h2>In attesa dello scontrino</h2>
          {open.map((f) => (
            <div key={f.id} className="row">
              <span className="grow">{kr(f.amount)}{f.chain_id ? ` da ${d.chainName(f.chain_id)}` : ''}<span className="muted small"> · {f.planned_item_ids.length} voci</span></span>
              <button className="d-link" onClick={() => remove(f.id)}>Elimina</button>
            </div>
          ))}
          <p className="muted small">Quando scansioni lo scontrino (entro 3 giorni) vedi lo scarto in Home.</p>
        </div>
      )}

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); save() }}>
        <h2>Prima di entrare</h2>
        <p className="muted small">Cosa pensi di comprare? Quello che finisce sullo scontrino e non è qui conta come “non previsto”.</p>
        <div className="row wrap">
          {choices.map((id) => (
            <button type="button" key={id} className={`pill ${planned.includes(id) ? 'on' : ''}`} aria-pressed={planned.includes(id)} onClick={() => toggle(id)}>
              {d.itemName(id)}
            </button>
          ))}
        </div>
        <label className="field">Negozio (facoltativo)
          <select value={chain} onChange={(e) => setChain(e.target.value)}>
            <option value="">Qualsiasi</option>
            {d.chains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field">Quanto pensi di spendere ({simbolo('spesa')})
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={estimate ? String(estimate) : 'es. 250'} />
        </label>
        {estimate > 0 && (
          <button type="button" className="d-link" onClick={() => setAmount(String(estimate))}>
            Usa la stima dagli ultimi prezzi: {kr(estimate)}
          </button>
        )}
        <button className="btn btn-primary" disabled={!(Number(amount.replace(',', '.')) > 0)}>Salva la previsione</button>
      </form>

      {results.length > 0 && (
        <div className="card stack">
          <h2>Come è andata</h2>
          {acc && (
            <p className="small">
              Sulle ultime {acc.count} spese {acc.avgOver > 0.02 ? <>spendi in media <b>il {Math.round(acc.avgOver * 100)}% in più</b> di quanto pensi.</>
                : acc.avgOver < -0.02 ? <>spendi in media il {Math.round(-acc.avgOver * 100)}% in meno di quanto pensi. 👏</> : <>ci azzecchi quasi sempre. 🎯</>}
            </p>
          )}
          <ul className="d-list">
            {results.slice(0, 10).map((r) => (
              <li key={r.forecast.id} className="h-fc">
                <div className="row">
                  <span className="grow">{new Date(r.purchased_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} · {d.chainName(r.chain_id)}</span>
                  <span className="num">{kr(r.forecast.amount)} → {kr(r.actual)}</span>
                  <span className={`h-diff ${r.diff > 0 ? 'over' : 'ok'}`}>{r.diff > 0 ? '+' : '−'}{kr(Math.abs(r.diff))}</span>
                </div>
                {r.unplanned.length > 0 && <p className="muted small">Non previsto: {r.unplanned.map((u) => d.itemName(u.item_id, u.raw_name)).join(', ')} ({kr(r.unplannedTotal)})</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
