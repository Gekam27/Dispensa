import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rhythmHints } from '../domain/dashboard'
import {
  CHALLENGE_WINDOW, challengeDays, challengeTarget, dailyAllowance, evaluateForecasts, examActive, fromYmd, ghostBasket, oneStoreRun, ymd,
} from '../domain/home'
import { isDemo } from '../lib/supabase'
import { DashView } from '../modules/dashboard/Dashboard'
import { kr } from '../modules/dashboard/format'
import { saveHome, useHome, type HomeData } from '../modules/home/useHome'
import '../modules/home/home.css'

const dayName = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })

/** Home: il numero del giorno, sfida, previsione, scansione; poi fantasma, budget, cosa ti serve, riepilogo. */
export function Home() {
  const { data, error, reload } = useHome()
  return (
    <section className="page">
      {isDemo && <p className="banner">Modalità demo: dati di prova, niente viene salvato.</p>}
      <h1 className="sr-only">Dispensa</h1>
      {error && <p className="error">Non riesco a caricare i dati: {error.message}</p>}
      {data ? <HomeBody d={data} reload={reload} /> : !error && <p className="muted">Carico…</p>}
    </section>
  )
}

function HomeBody({ d, reload }: { d: HomeData; reload: () => void }) {
  const [now] = useState(() => new Date())
  const exam = examActive(d.home.exam_until, now)
  const budget = d.settings.monthly_budget
  const a = budget ? dailyAllowance(d.lines, budget, now, d.home.payday_day) : null

  return (
    <>
      {exam && <ExamBanner d={d} reload={reload} />}
      <OneNumber d={d} />
      {a && <Challenge d={d} reload={reload} perDay={a.perDay} daysLeft={a.daysLeft} next={a.next} now={now} />}
      <ForecastCard d={d} now={now} />
      <Link className="btn btn-primary btn-block h-scan" to="/scontrini/nuovo">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-1.8a1.5 1.5 0 0 1 1.2-.7h2.8a1.5 1.5 0 0 1 1.2.7L15.9 6h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
          <circle cx="12" cy="12.4" r="3.4" />
        </svg>
        Scansiona uno scontrino
      </Link>
      {exam ? <QuickRun d={d} now={now} /> : (
        <>
          <GhostCard d={d} now={now} />
          <DashView view="oggi" />
          <div className="h-links">
            <Link className="card row nav-card" to="/cucina">
              <span className="nav-ico" aria-hidden="true">🍝</span>
              <span className="grow"><b>Menu della settimana</b><span className="muted small nav-sub">dai prezzi scesi</span></span>
              <span aria-hidden="true">›</span>
            </Link>
            <Link className="card row nav-card" to="/riepilogo">
              <span className="nav-ico" aria-hidden="true">🧾</span>
              <span className="grow"><b>La tua settimana</b><span className="muted small nav-sub">lo scontrino da condividere</span></span>
              <span aria-hidden="true">›</span>
            </Link>
            <Link className="card row nav-card" to="/impostazioni#esami">
              <span className="nav-ico" aria-hidden="true">📚</span>
              <span className="grow"><b>Periodo di esami?</b><span className="muted small nav-sub">Home ridotta all'osso</span></span>
              <span aria-hidden="true">›</span>
            </Link>
          </div>
        </>
      )}
    </>
  )
}

/** Un solo numero: kr al giorno fino al prossimo Lånekassen. */
function OneNumber({ d }: { d: HomeData }) {
  const [now] = useState(() => new Date())
  const budget = d.settings.monthly_budget
  if (!budget) {
    return (
      <div className="card h-hero h-empty">
        <p>Dimmi quanto hai per la spesa da un Lånekassen all'altro e qui vedrai <b>quanto puoi spendere al giorno</b>.</p>
        <Link className="btn h-sub" to="/impostazioni">Imposta il budget</Link>
      </div>
    )
  }
  const a = dailyAllowance(d.lines, budget, now, d.home.payday_day)
  const over = a.left < 0
  const amount = kr(a.perDay)
  const unit = amount.lastIndexOf(' ')
  return (
    <div className={`card h-hero${over ? ' is-over' : ''}`} aria-live="polite">
      <div className="h-eyebrow">Puoi spendere</div>
      <div className={`h-num ${over ? 'neg' : ''}`}>
        {amount.slice(0, unit)}<span className="h-unit">{amount.slice(unit)}</span> <small>al giorno</small>
      </div>
      <div className="h-sub">
        fino al Lånekassen di {dayName.format(a.next)} · {a.daysLeft === 1 ? 'domani' : `${a.daysLeft} giorni`}
      </div>
      {over ? (
        <div className="h-today over">Sei sotto di {kr(-a.left)}: fino al {a.next.getDate()} prova a usare la dispensa</div>
      ) : a.spentToday > 0 ? (
        <div className={`h-today ${a.todayLeft < 0 ? 'over' : ''}`}>
          Oggi {kr(a.spentToday)} · {a.todayLeft >= 0 ? `ti restano ${kr(a.todayLeft)}` : `${kr(-a.todayLeft)} oltre, domani il numero scende`}
        </div>
      ) : (
        <div className="h-today">Oggi niente spese finora</div>
      )}
      <div className="h-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, (a.spent / budget) * 100))}%` }} /></div>
      <div className="h-sub h-foot">Speso {kr(a.spent)} di {kr(budget)} dal {a.prev.getDate()}/{a.prev.getMonth() + 1}</div>
    </div>
  )
}

/** Sfida di fine mese: negli ultimi giorni prima del pagamento, un obiettivo al giorno fisso e una serie da allungare. */
function Challenge({ d, reload, perDay, daysLeft, next, now }: { d: HomeData; reload: () => void; perDay: number; daysLeft: number; next: Date; now: Date }) {
  const c = d.home.challenge
  const res = useMemo(() => (c ? challengeDays(c, d.lines, now) : null), [c, d.lines, now])
  async function start() {
    await saveHome({ challenge: { start: ymd(now), end: ymd(next), daily_target: challengeTarget(perDay) } })
    reload()
  }
  async function stop() {
    await saveHome({ challenge: null })
    reload()
  }
  if (c && res) {
    // Finita da più di 3 giorni: la togliamo per lasciare posto alla prossima.
    if (res.finished && now.getTime() - fromYmd(c.end).getTime() > 3 * 86_400_000) return null
    return (
      <div className="card stack">
        <div className="row"><h2 className="grow">🏁 Sfida di fine mese</h2><button className="d-link" onClick={stop}>{res.finished ? 'Chiudi' : 'Lascia'}</button></div>
        <p className="small">Al massimo <b>{kr(c.daily_target)} al giorno</b> fino al {c.end.slice(8)}/{c.end.slice(5, 7)}.</p>
        <div className="h-dots" role="list" aria-label="Giorni della sfida">
          {res.days.map((x) => (
            <span key={x.date} role="listitem" className={`h-dot ${x.status}`} title={`${x.date}: ${kr(x.spent)}`}
              aria-label={`${x.date}: ${x.status === 'ok' ? 'riuscito' : x.status === 'over' ? 'sforato' : x.status === 'today' ? 'oggi' : 'da fare'}`}>
              {Number(x.date.slice(8))}
            </span>
          ))}
        </div>
        <p className="muted small">
          {res.finished ? `Finita: ${res.won} giorni su ${res.played} sotto l'obiettivo.` : `${res.won} su ${res.played} riusciti${res.streak > 1 ? ` · serie di ${res.streak} 🔥` : ''}`}
        </p>
      </div>
    )
  }
  if (daysLeft > CHALLENGE_WINDOW || perDay <= 0) return null
  return (
    <div className="card stack">
      <h2>🏁 Sfida di fine mese</h2>
      <p className="small">Mancano {daysLeft} giorni al Lånekassen. Ce la fai a stare sotto <b>{kr(challengeTarget(perDay))} al giorno</b> ogni giorno?</p>
      <button className="btn" onClick={start}>Accetto la sfida</button>
    </div>
  )
}

/** Scontrino previsto: la previsione aperta o lo scarto dell'ultima. */
function ForecastCard({ d, now }: { d: HomeData; now: Date }) {
  const { results, open } = useMemo(() => evaluateForecasts(d.home.forecasts, d.lines), [d])
  const last = results[0]
  const recent = last && now.getTime() - new Date(last.purchased_at).getTime() < 4 * 86_400_000
  return (
    <Link className="card stack" to="/previsione">
      <div className="row"><h2 className="grow">🔮 Scontrino previsto</h2><span aria-hidden="true">›</span></div>
      {open[0] ? (
        <p className="small">Hai previsto <b>{kr(open[0].amount)}</b>{open[0].chain_id ? ` da ${d.chainName(open[0].chain_id)}` : ''}. Scansiona lo scontrino per vedere lo scarto.</p>
      ) : recent ? (
        <p className="small">
          Ultima spesa: previsti {kr(last.forecast.amount)}, spesi <b>{kr(last.actual)}</b>
          <span className={`h-diff ${last.diff > 0 ? 'over' : 'ok'}`}>{last.diff > 0 ? '+' : '−'}{kr(Math.abs(last.diff))}</span>
          {last.unplanned.length > 0 && <span className="muted"> · {kr(last.unplannedTotal)} non previsti</span>}
        </p>
      ) : (
        <p className="small muted">Prima di entrare nel negozio, scrivi quanto pensi di spendere.</p>
      )}
    </Link>
  )
}

function GhostCard({ d, now }: { d: HomeData; now: Date }) {
  const g = useMemo(() => ghostBasket(d.lines, d.prices, now), [d, now])
  if (g.loss < 1) return null
  return (
    <Link className="card row" to="/spesa-fantasma">
      <span className="grow">
        👻 <b>Spesa fantasma</b>
        <div className="small">Comprando sempre dove costava meno avresti speso <b>{kr(g.loss)}</b> in meno {g.coveredDays < 330 ? `in ${g.coveredDays} giorni` : "nell'ultimo anno"}.</div>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

function ExamBanner({ d, reload }: { d: HomeData; reload: () => void }) {
  async function off() {
    await saveHome({ exam_until: null })
    reload()
  }
  const until = d.home.exam_until!
  return (
    <div className="card row h-exam">
      <span className="grow">📚 <b>Modalità esami</b> fino al {until.slice(8)}/{until.slice(5, 7)}. In bocca al lupo!</span>
      <button className="d-link" onClick={off}>Esci</button>
    </div>
  )
}

/** Modalità esami: un solo negozio, le voci che ti servono, niente altro a cui pensare. */
function QuickRun({ d, now }: { d: HomeData; now: Date }) {
  const run = useMemo(() => {
    const ids = rhythmHints(d.lines, now).map((h) => h.item_id).slice(0, 10)
    const qty = (id: string) => {
      const l = [...d.lines].reverse().find((x) => x.item_id === id)
      return l ? l.quantity * (l.unit_size ?? 1) : 1
    }
    return { ids, best: oneStoreRun(ids, d.prices, qty) }
  }, [d, now])
  if (!run.ids.length) return <p className="muted small">Niente di urgente da comprare. Torna a studiare. 📖</p>
  return (
    <div className="card stack">
      <h2>⚡ Spesa lampo</h2>
      <p className="small">
        {run.best ? <>Un solo giro da <b>{d.chainName(run.best.chain_id)}</b>, circa {kr(run.best.total)}.</> : 'Le voci che probabilmente ti servono:'}
      </p>
      <ul className="mini">
        {run.ids.map((id) => <li key={id}>☐ {d.itemName(id)}</li>)}
      </ul>
    </div>
  )
}
