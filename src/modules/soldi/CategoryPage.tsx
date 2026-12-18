import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatSoldi } from '../../domain/money'
import { categoryOf } from '../../domain/money/categories'
import { upcomingInMonth } from '../../domain/money/recurring'
import { topMerchants } from '../../domain/money/stats'
import { budgetStatus } from '../../domain/money/totals'
import { BarChart } from '../dashboard/charts/BarChart'
import { HBars } from '../dashboard/charts/HBars'
import { Meter } from './SoldiPage'
import { useHistory, type SoldiHistory } from './useHistory'
import '../dashboard/dashboard.css'
import './soldi.css'
import { Ink, CatIcon } from '../../ui/ink'

const monthShort = new Intl.DateTimeFormat('it-IT', { month: 'short' })
const monthLong = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })
const dayFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })

/** Soldi › una categoria: questo mese contro la busta, gli ultimi 6 mesi, dove e cosa. */
export function CategoryPage() {
  const { id = '' } = useParams()
  const { data, error } = useHistory(6)
  return (
    <section className="page stack d-page">
      {error && <p className="error" role="alert">{error.message}</p>}
      {!data && !error && <p className="muted">Carico…</p>}
      {data && <CategoryBody h={data} id={id} />}
    </section>
  )
}

function CategoryBody({ h, id }: { h: SoldiHistory; id: string }) {
  const c = categoryOf(id, h.categories)
  const cur = h.months[h.months.length - 1]
  const movements = useMemo(() => h.months.map((m) => ({ m, list: m.movements.filter((x) => (x.category ?? 'altro') === id) })), [h, id])
  const mine = movements.flatMap((x) => x.list)
  const merchants = useMemo(() => topMerchants(mine, (cid) => h.chainName(cid), 6), [mine, h])
  if (!c) return <p>Categoria non trovata. <Link to="/soldi">Torna a Soldi</Link></p>
  const income = c.kind === 'income'
  const spent = cur.byCategory[id] ?? 0
  const upcoming = upcomingInMonth(h.recurring, cur.month, h.now).filter((x) => x.r.kind === 'expense' && x.r.category === id).reduce((s, x) => s + x.r.amount_nok, 0)
  const st = !income && c.budget ? budgetStatus(spent, c.budget, cur.month, h.now, cur.fixedByCategory[id] ?? 0, upcoming) : null
  const closed = h.months.slice(0, -1).map((m) => m.byCategory[id] ?? 0).filter((v) => v !== 0)
  const avg = closed.length ? closed.reduce((s, v) => s + v, 0) / closed.length : null
  const thisMonth = movements[movements.length - 1].list

  return (
    <>
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1><CatIcon icon={c.icon} label={c.label} size={28} /> {c.label}</h1></div>
      <div className="card stack">
        <div className="d-row">
          <span className="muted small">{monthLong.format(cur.month.start)}</span>
          {!income && <Link className="d-link" to="/soldi/budget">{c.budget ? 'Cambia busta' : 'Metti una busta'}</Link>}
        </div>
        <div className="s-big">{income ? '+' : ''}{formatSoldi(spent)}{st && <small> di {formatSoldi(st.budget)}</small>}</div>
        {st && (
          <>
            <Meter st={st} showToday light={false} />
            <p className={`small s-env-note ${st.state}`}>
              {st.left >= 0 ? `Restano ${formatSoldi(st.left)} · ${formatSoldi(st.perDay)} al giorno` : `Oltre di ${formatSoldi(-st.left)}`}
              {st.state !== 'over' && ` · a fine mese ~${formatSoldi(st.projected)}`}
            </p>
          </>
        )}
        {avg != null && <p className="muted small">Di solito {formatSoldi(avg)} al mese (media dei mesi passati con movimenti).</p>}
      </div>

      <section className="card" aria-labelledby="cat-trend">
        <h2 id="cat-trend">Ultimi 6 mesi</h2>
        <BarChart label={`${c.label} per mese`} format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)))}
          bars={h.months.map((m) => ({ key: m.month.start.toISOString(), label: monthShort.format(m.month.start), value: Math.max(0, m.byCategory[id] ?? 0), tip: monthLong.format(m.month.start) }))}
          selected={cur.month.start.toISOString()}
          refLine={c.budget && !income ? { value: c.budget, label: 'busta' } : undefined} />
      </section>

      {merchants.length > 0 && !income && (
        <section className="card" aria-labelledby="cat-where">
          <h2 id="cat-where">Dove</h2>
          <HBars rows={merchants.map((m) => ({ id: m.key, name: `${m.name} · ${m.count}×`, value: m.total }))} format={(v) => formatSoldi(v)} />
        </section>
      )}

      {id === 'spesa' && (
        <div className="s-links">
          <Link className="card row nav-card" to="/scontrini">
            <span className="nav-ico" aria-hidden="true"><Ink name="receipt" /></span>
            <span className="grow"><b>Cronologia scontrini</b><span className="muted small nav-sub">tutti gli scontrini, mese per mese</span></span>
            <span aria-hidden="true">›</span>
          </Link>
          <Link className="card row nav-card" to="/statistiche/spesa">
            <span className="nav-ico" aria-hidden="true"><Ink name="chart" /></span>
            <span className="grow"><b>Statistiche della spesa</b><span className="muted small nav-sub">catene, categorie alimentari, inflazione</span></span>
            <span aria-hidden="true">›</span>
          </Link>
        </div>
      )}

      <section aria-labelledby="cat-mov">
        <h2 id="cat-mov">Movimenti di questo mese</h2>
        {thisMonth.length ? (
          <ul className="s-list s-rows">
            {thisMonth.map((m) => (
              <li key={m.kind + m.id} className="s-row s-row-static">
                <span className="s-what">
                  <span className="s-name">{m.kind === 'receipt' ? `Scontrino ${h.chainName(m.receipt.chain_id)}` : m.payment.merchant}</span>
                  <span className="s-meta">{dayFmt.format(new Date(m.at))}{m.kind === 'payment' && m.payment.status === 'ignored' ? ' · ignorato' : ''}</span>
                </span>
                <span className={`s-amt ${income ? 'refund' : ''}`}>{m.amount == null ? '—' : `${income ? '+' : ''}${formatSoldi(m.amount)}`}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted small">Nessun movimento questo mese.</p>}
      </section>
    </>
  )
}
