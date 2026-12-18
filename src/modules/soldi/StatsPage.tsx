import { useMemo, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { formatSoldi } from '../../domain/money'
import { budgetPlan } from '../../domain/money/budget'
import { categoryOf } from '../../domain/money/categories'
import { byWeekday, compareCategories, cumulative, spentByDay, topMerchants, WEEKDAYS } from '../../domain/money/stats'
import { DashView } from '../dashboard/Dashboard'
import { BarChart } from '../dashboard/charts/BarChart'
import { HBars } from '../dashboard/charts/HBars'
import { LineChart } from '../dashboard/charts/LineChart'
import { useHistory, type SoldiHistory } from './useHistory'
import '../dashboard/dashboard.css'
import './soldi.css'

const monthShort = new Intl.DateTimeFormat('it-IT', { month: 'short' })
const monthLong = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })
const compact = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)))

/** Titolo della scheda Statistiche con i due segmenti: Soldi (tutte le spese) e Spesa (supermercato, dagli scontrini). */
function StatsHead() {
  return (
    <>
      <h1>Statistiche</h1>
      <nav className="d-seg" aria-label="Vista">
        <NavLink to="/statistiche" end className={({ isActive }) => (isActive ? 'active' : '')}>Soldi</NavLink>
        <NavLink to="/statistiche/spesa" className={({ isActive }) => (isActive ? 'active' : '')}>Spesa</NavLink>
      </nav>
    </>
  )
}

/** Statistiche › Spesa: le statistiche degli scontrini (settimane, catene, categorie alimentari, inflazione). */
export function SpesaStats() {
  return (
    <section className="page d-page">
      <StatsHead />
      <DashView view="spese" />
    </section>
  )
}

/** Statistiche › Soldi: andamento, categorie, esercenti, giorni, entrate e uscite. */
export function StatsPage() {
  const [range, setRange] = useState<6 | 12>(6)
  const { data, error } = useHistory(12)
  return (
    <section className="page d-page">
      <StatsHead />
      {error && <p className="error" role="alert">Non riesco a caricare le statistiche: {error.message}</p>}
      {!data && !error && <p className="muted" aria-live="polite">Carico…</p>}
      {data && <StatsBody h={data} range={range} setRange={setRange} />}
    </section>
  )
}

function StatsBody({ h, range, setRange }: { h: SoldiHistory; range: 6 | 12; setRange: (r: 6 | 12) => void }) {
  const months = h.months.slice(-range)
  const cur = h.months[h.months.length - 1]
  const prev = h.months[h.months.length - 2]
  const closed = h.months.slice(0, -1).filter((m) => m.total > 0 || m.income > 0)
  const hasData = h.months.some((m) => m.movements.length > 0)
  const plan = budgetPlan(h.categories, h.settings)
  const today = h.now.getDate()
  const prevSameDay = prev ? spentByDay(prev.movements, prev.month, today) : 0
  const delta = prevSameDay > 0 ? (cur.total - prevSameDay) / prevSameDay : null
  const avgMonth = closed.length ? closed.slice(-range).reduce((s, m) => s + m.total, 0) / closed.slice(-range).length : null
  const perDay = cur.total / Math.max(1, today)
  const [catPeriod, setCatPeriod] = useState<'month' | 'range'>('month')

  const catRows = useMemo(() => {
    const src = catPeriod === 'month' ? [cur] : months
    const sums = new Map<string, number>()
    for (const m of src) for (const [k, v] of Object.entries(m.byCategory)) sums.set(k, (sums.get(k) ?? 0) + v)
    return h.categories.filter((c) => c.kind === 'expense' && (sums.get(c.id) ?? 0) > 0)
      .map((c) => ({ id: c.id, name: `${c.icon} ${c.label}`, value: Math.round(((sums.get(c.id) ?? 0) / src.length) * 100) / 100 }))
      .sort((a, b) => b.value - a.value)
  }, [catPeriod, h, range]) // eslint-disable-line react-hooks/exhaustive-deps

  const allMovements = useMemo(() => months.flatMap((m) => m.movements), [h, range]) // eslint-disable-line react-hooks/exhaustive-deps
  const merchants = useMemo(() => topMerchants(allMovements, (id) => h.chainName(id)), [allMovements, h])
  const weekday = useMemo(() => byWeekday(allMovements, months[0].month.start, new Date(h.now.getFullYear(), h.now.getMonth(), h.now.getDate() + 1)), [allMovements, h]) // eslint-disable-line react-hooks/exhaustive-deps
  const compare = useMemo(() => compareCategories(cur, closed.slice(-3), h.categories.filter((c) => c.kind === 'expense').map((c) => c.id))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 6), [h]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!hasData) {
    return (
      <div className="card stack">
        <h2>Ancora niente da mostrare</h2>
        <p className="small">Le statistiche si riempiono con i pagamenti Apple Pay, le spese aggiunte a mano, le spese fisse e gli scontrini.</p>
        <Link className="btn btn-primary" to="/soldi">Vai a Soldi</Link>
      </div>
    )
  }

  const curLine = cumulative(cur.movements, cur.month, h.now)
  const prevLine = prev ? cumulative(prev.movements, prev.month) : []
  const hasIncome = months.some((m) => m.income > 0)

  return (
    <>
      <div className="s-kpis">
        <div className="card s-kpi">
          <small>Speso a {monthShort.format(cur.month.start)}</small>
          <b>{formatSoldi(cur.total)}</b>
          {delta != null && (
            <span className={delta > 0.02 ? 'd-bad' : delta < -0.02 ? 'd-good' : 'muted'}>
              {delta > 0 ? '▲' : '▼'} {Math.abs(Math.round(delta * 100))}% sul mese scorso a oggi
            </span>
          )}
        </div>
        <div className="card s-kpi">
          <small>Al giorno</small>
          <b>{formatSoldi(perDay)}</b>
          <span className="muted">media di questo mese</span>
        </div>
        {avgMonth != null && (
          <div className="card s-kpi">
            <small>Mese medio</small>
            <b>{formatSoldi(avgMonth)}</b>
            <span className="muted">ultimi {Math.min(range, closed.length)} mesi chiusi</span>
          </div>
        )}
        {hasIncome && (
          <div className="card s-kpi">
            <small>Messi da parte</small>
            <b className={cur.income - cur.total >= 0 ? 'd-good' : 'd-bad'}>{cur.income - cur.total >= 0 ? '+' : '−'}{formatSoldi(Math.abs(cur.income - cur.total))}</b>
            <span className="muted">entrate meno uscite, questo mese</span>
          </div>
        )}
      </div>

      <section className="card" aria-labelledby="st-trend">
        <div className="d-row">
          <h2 id="st-trend">Uscite per mese</h2>
          <div className="d-seg small" role="group" aria-label="Periodo">
            <button aria-pressed={range === 6} onClick={() => setRange(6)}>6 mesi</button>
            <button aria-pressed={range === 12} onClick={() => setRange(12)}>12 mesi</button>
          </div>
        </div>
        <BarChart label="Uscite per mese" format={compact}
          bars={months.map((m) => ({ key: m.month.start.toISOString(), label: monthShort.format(m.month.start), value: m.total, tip: monthLong.format(m.month.start) }))}
          selected={cur.month.start.toISOString()}
          refLine={plan.total ? { value: plan.total, label: `budget ${compact(plan.total)}` } : undefined} />
        <table className="sr-only">
          <caption>Uscite per mese</caption>
          <tbody>{months.map((m) => <tr key={m.month.start.toISOString()}><th>{monthLong.format(m.month.start)}</th><td>{formatSoldi(m.total)}</td></tr>)}</tbody>
        </table>
      </section>

      <section className="card" aria-labelledby="st-cum">
        <h2 id="st-cum">Questo mese contro il mese scorso</h2>
        <p className="muted small">Spesa cumulata, giorno per giorno.</p>
        <div className="s-legend" aria-hidden="true">
          <span><i style={{ background: 'var(--color-primary)' }} />{monthShort.format(cur.month.start)}</span>
          {prev && <span><i style={{ background: 'var(--color-faint)' }} />{monthShort.format(prev.month.start)}</span>}
        </div>
        <LineChart height={180} format={compact} dateFmt={(t) => `giorno ${t}`}
          series={[
            ...(prev ? [{ id: 'prev', name: monthShort.format(prev.month.start), color: 'var(--color-faint)', points: prevLine.map((p) => ({ t: p.day, v: p.value })) }] : []),
            { id: 'cur', name: monthShort.format(cur.month.start), color: 'var(--color-primary)', points: curLine.map((p) => ({ t: p.day, v: p.value })) },
          ]} />
      </section>

      <section className="card" aria-labelledby="st-cat">
        <div className="d-row">
          <h2 id="st-cat">Per categoria</h2>
          <div className="d-seg small" role="group" aria-label="Periodo categorie">
            <button aria-pressed={catPeriod === 'month'} onClick={() => setCatPeriod('month')}>Questo mese</button>
            <button aria-pressed={catPeriod === 'range'} onClick={() => setCatPeriod('range')}>Media {range} mesi</button>
          </div>
        </div>
        {catRows.length ? <HBars rows={catRows} format={(v) => formatSoldi(v)} /> : <p className="muted small">Nessuna spesa in questo periodo.</p>}
      </section>

      {compare.length > 0 && closed.length > 0 && (
        <section className="card" aria-labelledby="st-cmp">
          <h2 id="st-cmp">Rispetto al solito</h2>
          <p className="muted small">Questo mese contro la media degli ultimi {Math.min(3, closed.length)} mesi.</p>
          <table className="d-table s-cmp">
            <thead><tr><th>Categoria</th><th>Ora</th><th>Differenza</th></tr></thead>
            <tbody>
              {compare.map((c) => {
                const cat = categoryOf(c.id, h.categories)
                return (
                  <tr key={c.id}>
                    <td><Link to={`/soldi/categoria/${c.id}`}>{cat?.icon} {cat?.label}</Link><div className="muted small">di solito {formatSoldi(c.avg)}</div></td>
                    <td className="num">{formatSoldi(c.now)}</td>
                    <td className={`num ${c.diff > 0 ? 'd-bad' : 'd-good'}`}>{c.diff > 0 ? '+' : '−'}{formatSoldi(Math.abs(c.diff))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}

      {merchants.length > 0 && (
        <section className="card" aria-labelledby="st-merch">
          <h2 id="st-merch">Dove spendi di più</h2>
          <p className="muted small">Ultimi {range} mesi.</p>
          <HBars rows={merchants.map((m) => ({ id: m.key, name: `${m.name} · ${m.count}×`, value: m.total }))} format={(v) => formatSoldi(v)} />
        </section>
      )}

      <section className="card" aria-labelledby="st-week">
        <h2 id="st-week">Giorni della settimana</h2>
        <p className="muted small">Quanto spendi in media in quel giorno (senza le spese fisse).</p>
        <BarChart label="Spesa media per giorno della settimana" format={compact} height={140}
          bars={weekday.map((v, i) => ({ key: WEEKDAYS[i], label: WEEKDAYS[i], value: v, tip: `${WEEKDAYS[i]}, in media` }))}
          selected={WEEKDAYS[weekday.indexOf(Math.max(...weekday))]} />
      </section>

      {hasIncome && (
        <section className="card" aria-labelledby="st-flow">
          <h2 id="st-flow">Entrate e uscite</h2>
          <table className="d-table s-flowtbl">
            <thead><tr><th>Mese</th><th>Entrate</th><th>Uscite</th><th>Saldo</th></tr></thead>
            <tbody>
              {[...months].reverse().filter((m) => m.income || m.total).map((m) => (
                <tr key={m.month.start.toISOString()}>
                  <td>{monthShort.format(m.month.start)} {String(m.month.start.getFullYear()).slice(2)}</td>
                  <td className="num d-good">+{formatSoldi(m.income)}</td>
                  <td className="num">{formatSoldi(m.total)}</td>
                  <td className={`num ${m.income - m.total >= 0 ? 'd-good' : 'd-bad'}`}>{m.income - m.total >= 0 ? '+' : '−'}{formatSoldi(Math.abs(m.income - m.total))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
