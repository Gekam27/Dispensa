import { useNavigate } from 'react-router-dom'
import { History } from './History'
import { Overview } from './Overview'
import { ItemDetail } from './Prices'
import { Spend } from './Spend'
import { useDashboard } from './useDashboard'
import './dashboard.css'

export type View = 'oggi' | 'spese' | 'storico' | 'voce'

/**
 * Pezzi della dashboard montati nelle varie schede:
 * Home = "oggi" (budget, ti serve, potevi pagare meno), Scontrini = "storico",
 * Statistiche = "spese", scheda voce = "voce". Una sola fonte, niente doppioni.
 */
export function DashView({ view }: { view: View }) {
  const { data, error, reload } = useDashboard()
  return (
    <div className="d-page stack">
      {error && <p className="error" role="alert">Non riesco a caricare i dati: {error.message}</p>}
      {!data && !error && <p className="muted" aria-live="polite">Carico…</p>}
      {data && view === 'oggi' && <Overview d={data} reload={reload} />}
      {data && view === 'spese' && <Spend d={data} />}
      {data && view === 'storico' && <History d={data} reload={reload} />}
      {data && view === 'voce' && <ItemDetail d={data} />}
    </div>
  )
}

export function Dashboard({ view }: { view: 'spese' | 'voce' }) {
  const navigate = useNavigate()
  return (
    <section className="page">
      {view === 'voce' ? (
        <div className="page-head"><button className="d-back" onClick={() => navigate(-1)}>‹ Indietro</button></div>
      ) : (
        <h1>Statistiche</h1>
      )}
      <DashView view={view} />
    </section>
  )
}
