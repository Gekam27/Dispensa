import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { periodStart } from '../../domain/dashboard'
import { weekRecap, ymd } from '../../domain/home'
import { dayShort } from '../dashboard/format'
import { drawRecap, recapRows, shareCanvas } from './recapImage'
import { useHome, type HomeData } from './useHome'
import './home.css'

/** Riepilogo settimanale a forma di scontrino, condivisibile come immagine. */
export function Recap() {
  const { data } = useHome()
  return (
    <section className="page">
      <div className="page-head"><Link to="/">‹ Home</Link></div>
      <h1>La tua settimana</h1>
      {data ? <RecapBody d={data} /> : <p className="muted">Carico…</p>}
    </section>
  )
}

function RecapBody({ d }: { d: HomeData }) {
  const [thisWeek] = useState(() => periodStart(new Date(), 'week'))
  // Di base l'ultima settimana finita; con le frecce si va avanti e indietro.
  const [offset, setOffset] = useState(-1)
  const r = useMemo(() => {
    const start = new Date(thisWeek.getFullYear(), thisWeek.getMonth(), thisWeek.getDate() + 7 * offset)
    return weekRecap(d.lines, d.prices, start, d.itemName)
  }, [d, thisWeek, offset])
  const rows = recapRows(r, d.chainName)
  const last = new Date(r.end.getTime() - 86_400_000)
  const period = `${dayShort(r.start)} – ${dayShort(last)} ${last.getFullYear()}`

  async function share() {
    const c = drawRecap({ title: 'SCONTRINO DELLA SETTIMANA', period, rows })
    if (c) await shareCanvas(c, `settimana-${ymd(r.start)}.png`)
  }

  return (
    <>
      <div className="d-seg small" role="group" aria-label="Settimana">
        <button onClick={() => setOffset((o) => o - 1)}>‹ Prima</button>
        <button aria-pressed="true">{period}</button>
        <button onClick={() => setOffset((o) => o + 1)} disabled={offset >= 0}>Dopo ›</button>
      </div>
      {r.total === 0 && r.prevTotal === 0 ? (
        <p className="muted">Nessuna spesa in questa settimana.</p>
      ) : (
        <div className="h-receipt" aria-label="Riepilogo della settimana">
          <div className="h-receipt-title">SCONTRINO DELLA SETTIMANA</div>
          <div className="h-receipt-c">{period}</div>
          {rows.map((row, i) =>
            row === 'hr' ? <div key={i} className="h-receipt-hr" /> :
            row[0] === '__center' ? <div key={i} className="h-receipt-c"><b>{row[1]}</b></div> :
            <div key={i} className={`h-receipt-row ${row[0] === 'TOTALE' ? 'tot' : ''}`}><span>{row[0]}</span><span>{row[1]}</span></div>,
          )}
        </div>
      )}
      <button className="btn btn-primary btn-block" onClick={share} disabled={r.total === 0}>Condividi come immagine</button>
    </>
  )
}
