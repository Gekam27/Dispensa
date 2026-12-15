import { Link } from 'react-router-dom'
import { getData } from '../data'
import { formatNOK, round2 } from '../domain/money'
import { useAsync } from '../ui/hooks'
import { isDemo } from '../lib/supabase'

function monthStart(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
}

export function Home() {
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [lines, settings, receipts] = await Promise.all([ds.listLineSpend({ from: monthStart() }), ds.getSettings(), ds.listReceipts()])
    return { spent: round2(lines.reduce((s, l) => s + l.real_total, 0)), settings, last: receipts[0] }
  }, [])
  const budget = data?.settings.monthly_budget
  const pct = budget ? Math.min(100, (data!.spent / budget) * 100) : 0
  return (
    <section className="page">
      {isDemo && <p className="banner">Modalità demo: dati di prova, niente viene salvato.</p>}
      <h1>Questo mese</h1>
      <div className="card hero">
        <span className="muted">Speso (senza pant, con bonus)</span>
        <strong className="big">{data ? formatNOK(data.spent) : '…'}</strong>
        {budget ? (
          <>
            <div className="bar" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={data!.spent} aria-label="Budget del mese">
              <span style={{ width: `${pct}%` }} className={pct >= 100 ? 'over' : pct >= 80 ? 'warn' : ''} />
            </div>
            <span className="muted small">Budget {formatNOK(budget)} · restano {formatNOK(Math.max(0, budget - data!.spent))}</span>
          </>
        ) : (
          <Link to="/impostazioni" className="small">Imposta un budget mensile</Link>
        )}
      </div>
      <Link className="btn btn-primary btn-block" to="/scontrini/nuovo">📷 Scansiona uno scontrino</Link>
      <Link className="card row" to="/cucina"><span className="grow">🍝 Menu della settimana dai prezzi scesi</span><span aria-hidden="true">›</span></Link>
    </section>
  )
}
