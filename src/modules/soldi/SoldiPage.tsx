import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getData, type Payment } from '../../data'
import { formatNOK, formatSoldi } from '../../domain/money'
import { budgetPlan } from '../../domain/money/budget'
import { categoryOf, type MoneyCategory } from '../../domain/money/categories'
import { classifyPayment } from '../../domain/money/classify'
import { upcomingInMonth } from '../../domain/money/recurring'
import { budgetStatus, needsAttention, type BudgetStatus, type Movement } from '../../domain/money/totals'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { PaymentSheet } from './PaymentSheet'
import { useSoldi, type SoldiData } from './useSoldi'
import '../dashboard/dashboard.css'
import '../home/home.css'
import './soldi.css'
import { Ink, CatIcon, PurseArt } from '../../ui/ink'

const monthName = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })
const dayName = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' })
const dayMonth = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' })

/** Titolo "Soldi" con il bottone per aggiungere e gli strumenti del budget. */
export function SoldiHead({ add = true }: { add?: boolean }) {
  return (
    <>
      <div className="ink-head">
        <div className="grow">
          <h1>Soldi</h1>
          <p className="muted small">Ogni spesa nella sua busta.</p>
          {add && <Link className="btn btn-primary s-add" to="/soldi/nuovo" aria-label="Aggiungi una spesa o un'entrata">+ Aggiungi</Link>}
        </div>
        <PurseArt />
      </div>
      <nav className="s-tools" aria-label="Strumenti del budget">
        <Link to="/soldi/budget"><Ink name="target" size={20} />Budget</Link>
        <Link to="/soldi/fisse"><Ink name="repeat" size={20} />Spese fisse</Link>
        <Link to="/soldi/categorie"><Ink name="tag" size={20} />Categorie</Link>
        <Link to="/statistiche"><Ink name="chart" size={20} />Statistiche</Link>
      </nav>
    </>
  )
}

/** Avviso se la migrazione 0010 non è ancora stata eseguita. */
export function MigrationNote({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <p className="banner" role="status">
      Per salvare buste, categorie nuove, entrate e spese fisse esegui <b>0010_budget.sql</b> nel SQL Editor di Supabase (una volta sola).
    </p>
  )
}

export function SoldiPage() {
  const [offset, setOffset] = useState(0)
  const [now] = useState(() => new Date())
  const { data, error, reload } = useSoldi(offset)
  return (
    <section className="page d-page">
      <SoldiHead />
      <div className="s-month">
        <button onClick={() => setOffset((o) => o - 1)} aria-label="Mese prima">‹</button>
        <strong aria-live="polite">{monthName.format(data?.month.start ?? new Date(now.getFullYear(), now.getMonth() + offset, 1))}</strong>
        <button onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} aria-label="Mese dopo">›</button>
      </div>
      {error && (
        <p className="error" role="alert">
          Non riesco a caricare i soldi: {error.message}. Se hai appena aggiornato l'app, esegui <b>0009_soldi.sql</b> e <b>0010_budget.sql</b> nel SQL Editor di Supabase.
        </p>
      )}
      {!data && !error && <p className="muted" aria-live="polite">Carico…</p>}
      {data && <SoldiBody d={data} now={now} reload={() => { invalidateDashboard(); reload() }} current={offset === 0} />}
    </section>
  )
}

function inMonth(iso: string, d: SoldiData) {
  const t = Date.parse(iso)
  return t >= d.month.start.getTime() && t < d.month.end.getTime()
}

function SoldiBody({ d, reload, current, now }: { d: SoldiData; reload: () => void; current: boolean; now: Date }) {
  const [open, setOpen] = useState<Payment | null>(null)
  const navigate = useNavigate()
  const cat = (p: Payment) => (p.kind === 'income' ? p.category ?? 'entrate-altro' : classifyPayment(p, d.rules).category)
  const toFix = useMemo(() => d.payments.filter((p) => inMonth(p.paid_at, d) && needsAttention(p, cat(p))), [d]) // eslint-disable-line react-hooks/exhaustive-deps
  const toCheck = useMemo(() => d.payments.filter((p) => p.status === 'new' && inMonth(p.paid_at, d) && !needsAttention(p, cat(p))), [d]) // eslint-disable-line react-hooks/exhaustive-deps
  const hasPayments = d.payments.length > 0

  async function confirmAll() {
    const ds = await getData()
    for (const p of toCheck) await ds.updatePayment(p.id, { status: 'ok' })
    reload()
  }

  return (
    <>
      <MigrationNote show={d.needsBudgetMigration} />
      <Hero d={d} current={current} now={now} />
      {!hasPayments && current && (
        <div className="card stack">
          <h2>Le spese arrivano da sole</h2>
          <p className="small">Collega Apple Pay: ogni volta che paghi con l'iPhone, la spesa compare qui con la categoria già indovinata. Bastano 5 minuti, una volta sola.</p>
          <Link className="btn btn-primary" to="/soldi/collega">Collega i pagamenti automatici</Link>
          <Link className="btn" to="/soldi/nuovo">Aggiungi una spesa a mano</Link>
        </div>
      )}
      {(toFix.length > 0 || d.matches.ambiguous.length > 0) && (
        <section className="card stack s-fix" aria-labelledby="s-fix-title">
          <h2 id="s-fix-title">Da sistemare<span className="s-count">{toFix.length + d.matches.ambiguous.length}</span></h2>
          <ul className="s-list s-rows">
            {toFix.map((p) => (
              <li key={p.id}><PaymentRow p={p} category={cat(p)} cats={d.categories} onOpen={() => setOpen(p)} reason /></li>
            ))}
            {d.matches.ambiguous.map((m) => {
              const r = d.receipts.find((x) => x.id === m.receiptId)!
              return (
                <li key={m.receiptId}>
                  <button className="s-row" onClick={() => setOpen(d.payments.find((p) => p.id === m.paymentIds[0]) ?? null)}>
                    <span className="s-ico" aria-hidden="true"><Ink name="receipt" /></span>
                    <span className="s-what">
                      <span className="s-name">Scontrino {d.chainName(r.chain_id)}</span>
                      <span className="s-meta"><span className="s-tag warn">quale pagamento?</span><span>{m.paymentIds.length} possibili</span></span>
                    </span>
                    <span className="s-amt">{formatNOK(r.total)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {toCheck.length > 0 && (
        <div className="card row">
          <span className="grow small"><b>{toCheck.length === 1 ? '1 spesa arrivata' : `${toCheck.length} spese arrivate`} da sola</b> e già in categoria. Tutto giusto?</span>
          <button className="d-link" onClick={confirmAll}>Sì, va bene</button>
        </div>
      )}
      <Envelopes d={d} now={now} current={current} />
      {current && <Upcoming d={d} now={now} />}
      <Movements d={d} now={now} onOpen={setOpen} onReceipt={(id) => navigate(`/scontrini/${id}`)} />
      {open && <PaymentSheet payment={open} d={d} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload() }} />}
    </>
  )
}

const STATE_TEXT = { ok: 'In linea', warn: 'Di questo passo sfori', over: 'Budget superato' } as const

function Hero({ d, current, now }: { d: SoldiData; current: boolean; now: Date }) {
  const plan = budgetPlan(d.categories, d.settings)
  const spent = d.totals.total
  const income = d.totals.income
  const flows = income > 0 && (
    <div className="s-flows">
      <span><small>Entrate</small><b>+{formatSoldi(income)}</b></span>
      <span><small>Uscite</small><b>{formatSoldi(spent)}</b></span>
      <span><small>Saldo</small><b>{income - spent >= 0 ? '+' : '−'}{formatSoldi(Math.abs(income - spent))}</b></span>
    </div>
  )
  if (!plan.total) {
    return (
      <div className="card h-hero s-hero" aria-live="polite">
        <div className="h-eyebrow">Speso {current ? 'questo mese' : `a ${monthName.format(d.month.start)}`}</div>
        <div className="h-num">{formatSoldi(spent)}</div>
        <div className="h-sub">tutte le spese: pagamenti, spese fisse e scontrini, senza contarli due volte</div>
        {flows}
        {current && <Link className="btn s-hero-link" to="/soldi/budget">Crea il budget del mese</Link>}
      </div>
    )
  }
  const upcoming = current ? upcomingInMonth(d.recurring, d.month, now).reduce((sum, x) => sum + (x.r.kind === 'expense' ? x.r.amount_nok : 0), 0) : 0
  const st = budgetStatus(spent, plan.total, d.month, now, d.totals.fixed, upcoming)
  const over = st.left < 0
  return (
    <div className={`card h-hero s-hero${over ? ' is-over' : ''}`} aria-live="polite">
      <div className="s-hero-top">
        <div className="h-eyebrow">{over ? 'Oltre il budget di' : 'Restano'}</div>
        <Link className="s-hero-edit" to="/soldi/budget">Budget {formatSoldi(plan.total)} ›</Link>
      </div>
      <div className="h-num">{formatSoldi(Math.abs(st.left))}</div>
      <div className="h-sub">
        {current
          ? over ? 'fino a fine mese prova a spendere solo il necessario' : `${formatSoldi(st.perDay)} al giorno · ${st.daysLeft === 1 ? 'ultimo giorno' : `${st.daysLeft} giorni alla fine del mese`}`
          : `di ${formatSoldi(plan.total)} a ${monthName.format(d.month.start)}`}
      </div>
      <Meter st={st} showToday={current} />
      <div className="h-sub h-foot">
        Speso {formatSoldi(spent)}{d.totals.refunds < 0 ? ` · rimborsi ${formatSoldi(-d.totals.refunds)}` : ''}
        {current && <> · {STATE_TEXT[st.state]}{st.state !== 'over' ? `: a fine mese ~${formatSoldi(st.projected)}` : ''}</>}
      </div>
      {flows}
    </div>
  )
}

/** Barra del budget con il segno di dove "dovresti" essere oggi. */
export function Meter({ st, showToday, light = true }: { st: BudgetStatus; showToday: boolean; light?: boolean }) {
  return (
    <div className={light ? 'h-meter s-meter' : `s-bar ${st.state}`} role="meter" aria-valuemin={0} aria-valuemax={st.budget} aria-valuenow={Math.round(st.spent)}
      aria-label={`Speso ${formatSoldi(st.spent)} di ${formatSoldi(st.budget)}`}>
      <span style={{ width: `${Math.min(100, Math.max(0, st.used * 100))}%` }} />
      {showToday && st.elapsed > 0 && st.elapsed < 1 && <i style={{ left: `${st.elapsed * 100}%` }} title="Dove dovresti essere oggi" />}
    </div>
  )
}

/** Buste: una per categoria con budget (o con spese), con barra e semaforo. */
function Envelopes({ d, now, current }: { d: SoldiData; now: Date; current: boolean }) {
  const plan = budgetPlan(d.categories, d.settings)
  const expense = d.categories.filter((c) => c.kind === 'expense')
  const withBudget = expense.filter((c) => !c.hidden && c.budget)
  const extra = expense.filter((c) => !c.budget && (d.totals.byCategory[c.id] ?? 0) !== 0)
  if (!withBudget.length && !extra.length) {
    return (
      <Link className="card row nav-card" to="/soldi/budget">
        <span className="nav-ico" aria-hidden="true"><Ink name="target" /></span>
        <span className="grow"><b>Dividi il budget in buste</b><span className="muted small nav-sub">quanto per spesa, affitto, uscite, trasporti…</span></span>
        <span aria-hidden="true">›</span>
      </Link>
    )
  }
  return (
    <section className="card" aria-labelledby="s-env-title">
      <div className="d-row">
        <h2 id="s-env-title">Buste del mese</h2>
        <Link className="d-link" to="/soldi/budget">Modifica</Link>
      </div>
      <ul className="s-envs">
        {withBudget.map((c) => <EnvelopeRow key={c.id} c={c} spent={d.totals.byCategory[c.id] ?? 0} d={d} now={now} current={current} />)}
      </ul>
      {extra.length > 0 && (
        <>
          <h3 className="s-sub">Senza busta</h3>
          <ul className="s-envs">
            {extra.map((c) => <EnvelopeRow key={c.id} c={c} spent={d.totals.byCategory[c.id] ?? 0} d={d} now={now} current={current} />)}
          </ul>
        </>
      )}
      {plan.explicit && plan.unassigned > 0 && withBudget.length > 0 && (
        <p className="muted small s-env-foot">{formatSoldi(plan.unassigned)} del budget non sono in nessuna busta: coprono le spese «senza busta».</p>
      )}
      {plan.explicit && plan.unassigned < 0 && (
        <p className="small s-env-foot d-bad">Le buste superano il budget totale di {formatSoldi(-plan.unassigned)}.</p>
      )}
    </section>
  )
}

function EnvelopeRow({ c, spent, d, now, current }: { c: MoneyCategory; spent: number; d: SoldiData; now: Date; current: boolean }) {
  const upcoming = current ? upcomingInMonth(d.recurring, d.month, now).filter((x) => x.r.kind === 'expense' && x.r.category === c.id).reduce((s, x) => s + x.r.amount_nok, 0) : 0
  const st = c.budget ? budgetStatus(spent, c.budget, d.month, now, d.totals.fixedByCategory[c.id] ?? 0, upcoming) : null
  return (
    <li>
      <Link className="s-env" to={`/soldi/categoria/${c.id}`}>
        <span className="s-ico" aria-hidden="true"><CatIcon icon={c.icon} label={c.label} /></span>
        <span className="s-env-body">
          <span className="s-env-head">
            <span className="s-name">{c.label}</span>
            <span className={`s-amt ${spent < 0 ? 'refund' : st?.state === 'over' ? 'd-bad' : ''}`}>{formatSoldi(spent)}</span>
          </span>
          {st ? (
            <>
              <Meter st={st} showToday={current} light={false} />
              <span className={`s-env-note ${st.state}`}>
                {st.left >= 0 ? `restano ${formatSoldi(st.left)} di ${formatSoldi(st.budget)}` : `oltre di ${formatSoldi(-st.left)} su ${formatSoldi(st.budget)}`}
                {current && st.state === 'warn' ? ' · di questo passo sfori' : ''}
              </span>
            </>
          ) : <span className="s-env-note">nessun budget</span>}
        </span>
      </Link>
    </li>
  )
}

/** Spese ed entrate fisse che devono ancora arrivare questo mese. */
function Upcoming({ d, now }: { d: SoldiData; now: Date }) {
  const list = upcomingInMonth(d.recurring, d.month, now)
  if (!d.recurring.length) {
    if (d.needsBudgetMigration) return null
    return (
      <Link className="card row nav-card" to="/soldi/fisse">
        <span className="nav-ico" aria-hidden="true"><Ink name="repeat" /></span>
        <span className="grow"><b>Spese fisse</b><span className="muted small nav-sub">affitto, telefono, abbonamenti: si segnano da sole ogni mese</span></span>
        <span aria-hidden="true">›</span>
      </Link>
    )
  }
  if (!list.length) return null
  const out = list.filter((x) => x.r.kind === 'expense').reduce((s, x) => s + x.r.amount_nok, 0)
  return (
    <section className="card" aria-labelledby="s-up-title">
      <div className="d-row">
        <h2 id="s-up-title">In arrivo questo mese</h2>
        <Link className="d-link" to="/soldi/fisse">Gestisci</Link>
      </div>
      <ul className="s-list s-upcoming">
        {list.map(({ r, at }) => {
          const c = categoryOf(r.category, d.categories)
          return (
            <li key={r.id}>
              <span className="s-ico" aria-hidden="true">{c ? <CatIcon icon={c.icon} label={c.label} /> : <Ink name="repeat" />}</span>
              <span className="s-what"><span className="s-name">{r.label}</span><span className="s-meta">{dayMonth.format(at)}</span></span>
              <span className={`s-amt ${r.kind === 'income' ? 'refund' : ''}`}>{r.kind === 'income' ? '+' : ''}{formatSoldi(r.amount_nok)}</span>
            </li>
          )
        })}
      </ul>
      {out > 0 && <p className="muted small s-env-foot">{formatSoldi(out)} di spese fisse ancora da pagare: tienili da parte.</p>}
    </section>
  )
}

type Filter = 'all' | 'expense' | 'income' | string

function Movements({ d, now, onOpen, onReceipt }: { d: SoldiData; now: Date; onOpen: (p: Payment) => void; onReceipt: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const used = useMemo(() => {
    const ids = new Set(d.totals.movements.map((m) => m.category ?? 'altro'))
    return d.categories.filter((c) => ids.has(c.id))
  }, [d])
  const days = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const keep = (m: Movement) => {
      const income = m.kind === 'payment' && !!m.income
      if (filter === 'expense' && income) return false
      if (filter === 'income' && !income) return false
      if (filter !== 'all' && filter !== 'expense' && filter !== 'income' && (m.category ?? 'altro') !== filter) return false
      if (!needle) return true
      const name = m.kind === 'payment' ? `${m.payment.merchant} ${m.payment.note ?? ''}` : d.chainName(m.receipt.chain_id)
      const label = categoryOf(m.category, d.categories)?.label ?? ''
      return `${name} ${label}`.toLowerCase().includes(needle)
    }
    const out = new Map<string, Movement[]>()
    for (const m of d.totals.movements) {
      if (!keep(m)) continue
      const k = new Date(m.at).toDateString()
      out.set(k, [...(out.get(k) ?? []), m])
    }
    return [...out.entries()]
  }, [d, q, filter])
  const today = now.toDateString()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()
  return (
    <section aria-labelledby="s-mov-title" className="s-movs">
      <h2 id="s-mov-title">Movimenti</h2>
      {d.totals.movements.length > 0 && (
        <div className="s-filter">
          <input type="search" placeholder="Cerca negozio, nota, categoria" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca nei movimenti" />
          <div className="s-chips" role="group" aria-label="Filtra">
            {([['all', 'Tutti'], ['expense', 'Uscite'], ['income', 'Entrate']] as const).map(([id, label]) => (
              <button key={id} className="s-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
            ))}
            {used.map((c) => (
              <button key={c.id} className="s-chip" aria-pressed={filter === c.id} onClick={() => setFilter(filter === c.id ? 'all' : c.id)}>
                <CatIcon icon={c.icon} label={c.label} size={20} /> {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {!days.length && <p className="muted small">{d.totals.movements.length ? 'Nessun movimento con questo filtro.' : 'Nessun movimento in questo mese.'}</p>}
      {days.map(([day, items]) => {
        const sum = items.reduce((s, m) => {
          if (m.kind === 'payment' && (m.payment.status === 'ignored' || m.amount == null)) return s
          return s + (m.kind === 'payment' && m.income ? -(m.amount ?? 0) : m.amount ?? 0)
        }, 0)
        return (
          <div className="s-day" key={day}>
            <div className="s-day-head"><span>{day === today ? 'Oggi' : day === yesterday ? 'Ieri' : dayName.format(new Date(day))}</span><span>{sum < 0 ? `+${formatSoldi(-sum)}` : formatSoldi(sum)}</span></div>
            <ul className="s-list s-rows">
              {items.map((m) => (
                <li key={m.kind + m.id}>
                  {m.kind === 'payment' ? (
                    <PaymentRow p={m.payment} category={m.category} cats={d.categories} onOpen={() => onOpen(m.payment)} />
                  ) : (
                    <button className="s-row" onClick={() => onReceipt(m.id)}>
                      <span className="s-ico" aria-hidden="true"><Ink name="basket" /></span>
                      <span className="s-what">
                        <span className="s-name">{d.chainName(m.receipt.chain_id)}</span>
                        <span className="s-meta"><span>Spesa</span><span className="s-tag">scontrino</span><span>{timeFmt.format(new Date(m.at))}</span></span>
                      </span>
                      <span className="s-amt">{formatNOK(m.amount)}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

const REASON: Record<string, string> = { amount: 'importo da leggere', duplicate: 'possibile doppione', category: 'categoria?' }

export function PaymentRow({ p, category, cats, onOpen, reason }: { p: Payment; category: string | null; cats?: MoneyCategory[]; onOpen: () => void; reason?: boolean }) {
  const c = categoryOf(category, cats)
  const why = needsAttention(p, category)
  const income = p.kind === 'income'
  const amtClass = p.status === 'ignored' ? 'off' : p.amount_nok == null ? 'unknown' : income || p.amount_nok < 0 ? 'refund' : ''
  return (
    <button className="s-row" onClick={onOpen}>
      <span className={`s-ico${c ? '' : ' q'}`} aria-hidden="true">{c ? <CatIcon icon={c.icon} label={c.label} /> : '?'}</span>
      <span className="s-what">
        <span className="s-name">{p.merchant}</span>
        <span className="s-meta">
          <span>{c ? c.label : 'Senza categoria'}</span>
          {p.status === 'ignored' && <span className="s-tag">{p.source === 'recurring' ? 'saltata' : 'ignorato'}</span>}
          {p.receipt_id && <span className="s-tag ok">scontrino</span>}
          {(reason || why === 'amount' || why === 'duplicate') && why && <span className="s-tag warn">{REASON[why]}</span>}
          {p.source === 'auto' && p.status === 'new' && !why && <span className="s-tag auto">auto</span>}
          {p.source === 'manual' && !income && <span className="s-tag">manuale</span>}
          {p.source === 'recurring' && <span className="s-tag">fissa</span>}
          {income && <span className="s-tag ok">entrata</span>}
          {!reason && <span>{timeFmt.format(new Date(p.paid_at))}</span>}
        </span>
      </span>
      <span className={`s-amt ${amtClass}`}>
        {p.amount_nok == null ? p.amount_raw ?? '—' : income ? `+${formatSoldi(p.amount_nok)}` : p.amount_nok < 0 ? `+${formatSoldi(-p.amount_nok)}` : formatSoldi(p.amount_nok)}
      </span>
    </button>
  )
}
