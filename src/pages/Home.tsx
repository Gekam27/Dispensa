import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CHALLENGE_WINDOW, challengeDays, challengeTarget, dailyAllowance, evaluateForecasts, fromYmd, ghostBasket, ymd,
} from '../domain/home'
import { getData } from '../data'
import { simbolo } from '../domain/currency'
import { isDemo } from '../lib/supabase'
import { DashView } from '../modules/dashboard/Dashboard'
import { kr } from '../modules/dashboard/format'
import { saveHome, useHome, type HomeData } from '../modules/home/useHome'
import '../modules/home/home.css'
import { Ink, StillLife } from '../ui/ink'

/** Home: quanto puoi spendere oggi, sfida, previsione, scansione; poi fantasma, budget, cosa ti serve, riepilogo. */
export function Home() {
  const { data, error, reload } = useHome()
  const [today] = useState(() => new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))
  return (
    <section className="page">
      {isDemo && <p className="banner">Modalità demo: dati di prova, niente viene salvato.</p>}
      <header className="h-top">
        <h1 className="h-brand">Dispensa</h1>
        <span className="h-date">{today}</span>
      </header>
      <StillLife />
      {error && <p className="error">Non riesco a caricare i dati: {error.message}</p>}
      {data ? <HomeBody d={data} reload={reload} /> : !error && <p className="muted">Carico…</p>}
    </section>
  )
}

function HomeBody({ d, reload }: { d: HomeData; reload: () => void }) {
  const [now] = useState(() => new Date())
  const budget = d.settings.monthly_budget
  const a = budget ? dailyAllowance(d.lines, budget, now) : null

  return (
    <>
      <OneNumber d={d} onSaved={reload} />
      {a && <Challenge d={d} reload={reload} perDay={a.perDay} daysLeft={a.daysLeft} next={a.next} now={now} />}
      <Link className="btn btn-primary btn-block h-scan" to="/scontrini/nuovo">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-1.8a1.5 1.5 0 0 1 1.2-.7h2.8a1.5 1.5 0 0 1 1.2.7L15.9 6h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
          <circle cx="12" cy="12.4" r="3.4" />
        </svg>
        Scansiona scontrino
      </Link>
      <nav className="h-rows" aria-label="Spesa">
        <ForecastRow d={d} now={now} />
        <GhostRow d={d} now={now} />
        <Link className="h-row" to="/scontrini">
          <Ink name="receipts" size={30} />
          <span className="grow"><b>Scontrini</b><span className="h-row-sub">la cronologia di tutte le spese</span></span>
          <span className="h-arrow" aria-hidden="true">→</span>
        </Link>
      </nav>
      <DashView view="oggi" />
      <nav className="h-rows" aria-label="Altro dalla spesa">
        <Link className="h-row" to="/cucina">
          <Ink name="bowl" size={30} />
          <span className="grow"><b>Menu della settimana</b><span className="h-row-sub">dai prezzi scesi</span></span>
          <span className="h-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="h-row" to="/riepilogo">
          <Ink name="receipt" size={30} />
          <span className="grow"><b>La tua settimana</b><span className="h-row-sub">lo scontrino da condividere</span></span>
          <span className="h-arrow" aria-hidden="true">→</span>
        </Link>
      </nav>
    </>
  )
}

/** Un solo numero: kr al giorno fino a fine mese. */
function OneNumber({ d, onSaved }: { d: HomeData; onSaved: () => void }) {
  const [now] = useState(() => new Date())
  const budget = d.settings.monthly_budget
  if (!budget) {
    return (
      <div className="h-hero h-empty">
        <p>Scegli quanto vuoi spendere <b>per la spesa</b> al mese e qui vedrai <b>quanto puoi spendere al giorno</b> fino a fine mese.</p>
        <SpesaBudgetForm onSaved={onSaved} />
      </div>
    )
  }
  const a = dailyAllowance(d.lines, budget, now)
  const over = a.left < 0
  const amount = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(Math.round(a.perDay))
  return (
    <div className={`h-hero${over ? ' is-over' : ''}`} aria-live="polite">
      <div className="h-eyebrow">Per la spesa puoi spendere oggi</div>
      <div className={`h-num ${over ? 'neg' : ''}`}>
        {amount} <small>{simbolo('spesa')} al giorno</small>
      </div>
      {over ? (
        <div className="h-today over">Hai superato il budget del mese di {kr(-a.left)}: fino a fine mese prova a usare quello che hai in casa</div>
      ) : a.spentToday > 0 ? (
        <div className={`h-today ${a.todayLeft < 0 ? 'over' : ''}`}>
          Oggi {kr(a.spentToday)} · {a.todayLeft >= 0 ? `ti restano ${kr(a.todayLeft)}` : `${kr(-a.todayLeft)} oltre, domani il numero scende`}
        </div>
      ) : (
        <div className="h-today">Oggi niente spese finora</div>
      )}
      <div className="h-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, (a.spent / budget) * 100))}%` }} /></div>
      <div className="h-foot"><span>Speso {kr(a.spent)} di {kr(budget)}</span><span>{a.daysLeft === 1 ? 'ultimo giorno' : `ancora ${a.daysLeft} giorni`}</span></div>
    </div>
  )
}

/** Sfida di fine mese: negli ultimi giorni del mese, un obiettivo al giorno fisso e una serie da allungare. */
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
        <div className="row"><h2 className="grow">Sfida di fine mese</h2><button className="d-link" onClick={stop}>{res.finished ? 'Chiudi' : 'Lascia'}</button></div>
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
          {res.finished ? `Finita: ${res.won} giorni su ${res.played} sotto l'obiettivo.` : `${res.won} su ${res.played} riusciti${res.streak > 1 ? ` · serie di ${res.streak}` : ''}`}
        </p>
      </div>
    )
  }
  if (daysLeft > CHALLENGE_WINDOW || perDay <= 0) return null
  return (
    <div className="card stack">
      <h2>Sfida di fine mese</h2>
      <p className="small">Mancano {daysLeft} giorni alla fine del mese. Ce la fai a stare sotto <b>{kr(challengeTarget(perDay))} al giorno</b> ogni giorno?</p>
      <button className="btn" onClick={start}>Accetto la sfida</button>
    </div>
  )
}

/** Scontrino previsto: la previsione aperta o lo scarto dell'ultima. */
function ForecastRow({ d, now }: { d: HomeData; now: Date }) {
  const { results, open } = useMemo(() => evaluateForecasts(d.home.forecasts, d.lines), [d])
  const last = results[0]
  const recent = last && now.getTime() - new Date(last.purchased_at).getTime() < 4 * 86_400_000
  return (
    <Link className="h-row" to="/previsione">
      <Ink name="crystal" size={30} />
      <span className="grow"><b>Scontrino previsto</b>
      {open[0] ? (
        <span className="h-row-sub">Hai previsto <b>{kr(open[0].amount)}</b>{open[0].chain_id ? ` da ${d.chainName(open[0].chain_id)}` : ''}. Scansiona lo scontrino per vedere lo scarto.</span>
      ) : recent ? (
        <span className="h-row-sub">
          Ultima spesa: previsti {kr(last.forecast.amount)}, spesi <b>{kr(last.actual)}</b>
          <span className={`h-diff ${last.diff > 0 ? 'over' : 'ok'}`}>{last.diff > 0 ? '+' : '−'}{kr(Math.abs(last.diff))}</span>
          {last.unplanned.length > 0 && <span> · {kr(last.unplannedTotal)} non previsti</span>}
        </span>
      ) : (
        <span className="h-row-sub">Indovina il totale prima di entrare nel negozio.</span>
      )}
      </span>
      <span className="h-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

function GhostRow({ d, now }: { d: HomeData; now: Date }) {
  const g = useMemo(() => ghostBasket(d.lines, d.prices, now), [d, now])
  if (g.loss < 1) return null
  return (
    <Link className="h-row" to="/spesa-fantasma">
      <Ink name="ghost" size={30} className="ink-ico ink-dashed" />
      <span className="grow">
        <b>Spesa fantasma</b>
        <span className="h-row-sub"><span className="h-red">{kr(g.loss)}</span> lasciati sul tavolo {g.coveredDays < 330 ? `in ${g.coveredDays} giorni` : "nell'ultimo anno"}.</span>
      </span>
      <span className="h-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

/** Budget della spesa (supermercato): è della parte Spesa, distinto dal budget di Soldi. */
function SpesaBudgetForm({ onSaved }: { onSaved: () => void }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const n = Number(v.replace(/\s/g, '').replace(',', '.'))
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!(n > 0)) return
    setBusy(true)
    await (await getData()).saveSettings({ monthly_budget: Math.round(n * 100) / 100 })
    onSaved()
  }
  return (
    <form className="h-budget-form" onSubmit={save}>
      <label className="sr-only" htmlFor="h-budget">Budget della spesa al mese ({simbolo('spesa')})</label>
      <input id="h-budget" inputMode="decimal" placeholder={`es. 4000 ${simbolo('spesa')} al mese`} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn" disabled={busy || !(n > 0)}>Salva</button>
    </form>
  )
}
