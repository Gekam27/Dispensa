import { useMemo, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { getData, type Payment, type SpendCategory } from '../../data'
import { formatSoldi } from '../../domain/money'
import { SPEND_CATEGORIES, spendCategory } from '../../domain/money/categories'
import { classifyPayment } from '../../domain/money/classify'
import { needsAttention, type Movement } from '../../domain/money/totals'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { PaymentSheet } from './PaymentSheet'
import { useSoldi, type SoldiData } from './useSoldi'
import '../dashboard/dashboard.css'
import '../home/home.css'
import './soldi.css'

const monthName = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })
const dayName = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' })

/** Titolo "Soldi" con i due segmenti: il mese (buste e movimenti) e l'andamento (le vecchie Statistiche). */
export function SoldiHead({ add = true }: { add?: boolean }) {
  return (
    <>
      <div className="s-head">
        <h1>Soldi</h1>
        {add && <Link className="btn btn-primary" to="/soldi/nuovo" aria-label="Aggiungi una spesa a mano">+ Aggiungi</Link>}
      </div>
      <nav className="d-seg" aria-label="Vista">
        <NavLink to="/soldi" end className={({ isActive }) => (isActive ? 'active' : '')}>Mese</NavLink>
        <NavLink to="/soldi/andamento" className={({ isActive }) => (isActive ? 'active' : '')}>Andamento</NavLink>
      </nav>
    </>
  )
}

export function SoldiPage() {
  const [offset, setOffset] = useState(0)
  const [now] = useState(() => new Date())
  const { data, error, reload } = useSoldi(offset)
  return (
    <section className="page">
      <SoldiHead />
      <div className="s-month">
        <button onClick={() => setOffset((o) => o - 1)} aria-label="Mese prima">‹</button>
        <strong aria-live="polite">{monthName.format(data?.month.start ?? new Date(now.getFullYear(), now.getMonth() + offset, 1))}</strong>
        <button onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} aria-label="Mese dopo">›</button>
      </div>
      {error && (
        <p className="error" role="alert">
          Non riesco a caricare i soldi: {error.message}. Se hai appena aggiornato l'app, esegui <b>0009_soldi.sql</b> nel SQL Editor di Supabase.
        </p>
      )}
      {!data && !error && <p className="muted" aria-live="polite">Carico…</p>}
      {data && <SoldiBody d={data} now={now} reload={() => { invalidateDashboard(); reload() }} current={offset === 0} />}
    </section>
  )
}

function SoldiBody({ d, reload, current, now }: { d: SoldiData; reload: () => void; current: boolean; now: Date }) {
  const [open, setOpen] = useState<Payment | null>(null)
  const navigate = useNavigate()
  const cat = (p: Payment) => classifyPayment(p, d.rules).category
  const toFix = useMemo(() => d.payments.filter((p) => Date.parse(p.paid_at) >= d.month.start.getTime() && Date.parse(p.paid_at) < d.month.end.getTime()
    && needsAttention(p, classifyPayment(p, d.rules).category)), [d])
  const toCheck = useMemo(() => d.payments.filter((p) => p.status === 'new' && !needsAttention(p, classifyPayment(p, d.rules).category)
    && Date.parse(p.paid_at) >= d.month.start.getTime() && Date.parse(p.paid_at) < d.month.end.getTime()), [d])
  const hasPayments = d.payments.length > 0

  async function confirmAll() {
    const ds = await getData()
    for (const p of toCheck) await ds.updatePayment(p.id, { status: 'ok' })
    reload()
  }

  return (
    <>
      <Hero d={d} current={current} now={now} />
      {!hasPayments && current && (
        <div className="card stack">
          <h2>💳 Le spese arrivano da sole</h2>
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
              <li key={p.id}><PaymentRow p={p} category={cat(p)} onOpen={() => setOpen(p)} reason /></li>
            ))}
            {d.matches.ambiguous.map((m) => {
              const r = d.receipts.find((x) => x.id === m.receiptId)!
              return (
                <li key={m.receiptId}>
                  <button className="s-row" onClick={() => setOpen(d.payments.find((p) => p.id === m.paymentIds[0]) ?? null)}>
                    <span className="s-ico" aria-hidden="true">🧾</span>
                    <span className="s-what">
                      <span className="s-name">Scontrino {d.chainName(r.chain_id)}</span>
                      <span className="s-meta"><span className="s-tag warn">quale pagamento?</span><span>{m.paymentIds.length} possibili</span></span>
                    </span>
                    <span className="s-amt">{formatSoldi(r.total)}</span>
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
      <Envelopes d={d} />
      <Movements d={d} now={now} onOpen={setOpen} onReceipt={(id) => navigate(`/scontrini/${id}`)} />
      {open && <PaymentSheet payment={open} d={d} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload() }} />}
    </>
  )
}

function Hero({ d, current, now }: { d: SoldiData; current: boolean; now: Date }) {
  const budget = d.settings.total_budget
  const spent = d.totals.total
  const daysLeft = current ? Math.round((d.month.end.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000) : 0
  if (!budget) {
    return (
      <div className="card h-hero s-hero" aria-live="polite">
        <div className="h-eyebrow">Speso {current ? 'questo mese' : `a ${monthName.format(d.month.start)}`}</div>
        <div className="h-num">{formatSoldi(spent)}</div>
        <div className="h-sub">tutte le spese: pagamenti e scontrini, senza contarli due volte</div>
        {current && <Link className="btn s-hero-link" to="/impostazioni">Imposta un budget del mese</Link>}
      </div>
    )
  }
  const left = budget - spent
  const over = left < 0
  return (
    <div className={`card h-hero s-hero${over ? ' is-over' : ''}`} aria-live="polite">
      <div className="h-eyebrow">{over ? 'Oltre il budget di' : 'Restano'}</div>
      <div className="h-num">{formatSoldi(Math.abs(left))}</div>
      <div className="h-sub">
        di {formatSoldi(budget)} {current ? `· ${daysLeft === 1 ? 'ultimo giorno' : `${daysLeft} giorni alla fine del mese`}` : `a ${monthName.format(d.month.start)}`}
      </div>
      <div className="h-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, (spent / budget) * 100))}%` }} /></div>
      <div className="h-sub h-foot">Speso {formatSoldi(spent)}{d.totals.refunds < 0 ? ` · rimborsi ${formatSoldi(-d.totals.refunds)}` : ''}</div>
    </div>
  )
}

function Envelopes({ d }: { d: SoldiData }) {
  const rows = SPEND_CATEGORIES.map((c) => ({ ...c, value: d.totals.byCategory[c.id] })).filter((c) => c.value !== 0 || c.id === 'spesa')
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)), d.settings.monthly_budget ?? 0)
  const spesaBudget = d.settings.monthly_budget
  return (
    <section className="card">
      <h2>Buste del mese</h2>
      <ul className="d-hbars">
        {rows.map((r) => {
          const ref = r.id === 'spesa' && spesaBudget ? spesaBudget : max
          const over = r.id === 'spesa' && spesaBudget != null && r.value > spesaBudget
          return (
            <li key={r.id}>
              <div className="d-hbars-head">
                <span><span className="s-env-icon" aria-hidden="true">{r.icon}</span>{r.label}
                  {r.id === 'spesa' && spesaBudget ? <small>di {formatSoldi(spesaBudget)}</small> : null}
                </span>
                <span className={`num ${r.value < 0 ? 'd-good' : over ? 'd-bad' : ''}`}>{formatSoldi(r.value)}</span>
              </div>
              <div className="d-hbars-track">
                <div className="d-hbars-fill" style={{ width: `${Math.min(100, Math.max(0, (Math.abs(r.value) / ref) * 100))}%`, background: r.value < 0 ? 'var(--color-good)' : over ? 'var(--color-danger)' : 'var(--color-primary)' }} />
              </div>
            </li>
          )
        })}
      </ul>
      <p className="muted small" style={{ marginTop: 12 }}>La busta Spesa usa il budget della spesa; gli scontrini abbinati a un pagamento contano una volta sola.</p>
    </section>
  )
}

function Movements({ d, now, onOpen, onReceipt }: { d: SoldiData; now: Date; onOpen: (p: Payment) => void; onReceipt: (id: string) => void }) {
  const days = useMemo(() => {
    const out = new Map<string, Movement[]>()
    for (const m of d.totals.movements) {
      const k = new Date(m.at).toDateString()
      out.set(k, [...(out.get(k) ?? []), m])
    }
    return [...out.entries()]
  }, [d])
  if (!days.length) return <p className="muted small">Nessun movimento in questo mese.</p>
  const today = now.toDateString()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()
  return (
    <section aria-labelledby="s-mov-title">
      <h2 id="s-mov-title">Movimenti</h2>
      {days.map(([day, items]) => {
        const sum = items.reduce((s, m) => s + (m.kind === 'payment' && (m.payment.status === 'ignored' || m.amount == null) ? 0 : m.amount ?? 0), 0)
        return (
          <div className="s-day" key={day}>
            <div className="s-day-head"><span>{day === today ? 'Oggi' : day === yesterday ? 'Ieri' : dayName.format(new Date(day))}</span><span>{formatSoldi(sum)}</span></div>
            <ul className="s-list s-rows">
              {items.map((m) => (
                <li key={m.kind + m.id}>
                  {m.kind === 'payment' ? (
                    <PaymentRow p={m.payment} category={m.category} onOpen={() => onOpen(m.payment)} />
                  ) : (
                    <button className="s-row" onClick={() => onReceipt(m.id)}>
                      <span className="s-ico" aria-hidden="true">🛒</span>
                      <span className="s-what">
                        <span className="s-name">{d.chainName(m.receipt.chain_id)}</span>
                        <span className="s-meta"><span>Spesa</span><span className="s-tag">scontrino</span><span>{timeFmt.format(new Date(m.at))}</span></span>
                      </span>
                      <span className="s-amt">{formatSoldi(m.amount)}</span>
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

export function PaymentRow({ p, category, onOpen, reason }: { p: Payment; category: SpendCategory | null; onOpen: () => void; reason?: boolean }) {
  const c = spendCategory(category)
  const why = needsAttention(p, category)
  const amtClass = p.status === 'ignored' ? 'off' : p.amount_nok == null ? 'unknown' : p.amount_nok < 0 ? 'refund' : ''
  return (
    <button className="s-row" onClick={onOpen}>
      <span className={`s-ico${c ? '' : ' q'}`} aria-hidden="true">{c?.icon ?? '?'}</span>
      <span className="s-what">
        <span className="s-name">{p.merchant}</span>
        <span className="s-meta">
          <span>{c ? c.label : 'Senza categoria'}</span>
          {p.status === 'ignored' && <span className="s-tag">ignorato</span>}
          {p.receipt_id && <span className="s-tag ok">✓ scontrino</span>}
          {(reason || why === 'amount' || why === 'duplicate') && why && <span className="s-tag warn">{REASON[why]}</span>}
          {p.source === 'auto' && p.status === 'new' && !why && <span className="s-tag auto">auto</span>}
          {p.source === 'manual' && <span className="s-tag">manuale</span>}
          {!reason && <span>{timeFmt.format(new Date(p.paid_at))}</span>}
        </span>
      </span>
      <span className={`s-amt ${amtClass}`}>
        {p.amount_nok == null ? p.amount_raw ?? '—' : p.amount_nok < 0 ? `+${formatSoldi(-p.amount_nok)}` : formatSoldi(p.amount_nok)}
      </span>
    </button>
  )
}
