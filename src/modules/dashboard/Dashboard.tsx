import { NavLink, useNavigate } from 'react-router-dom'
import { History } from './History'
import { Overview } from './Overview'
import { ItemDetail, PriceList } from './Prices'
import { Spend } from './Spend'
import { useDashboard } from './useDashboard'
import './dashboard.css'

export type View = 'oggi' | 'spese' | 'storico' | 'prezzi' | 'voce'
const VIEWS: { id: Exclude<View, 'voce'>; label: string; path: string }[] = [
  { id: 'oggi', label: 'Oggi', path: '/statistiche' },
  { id: 'spese', label: 'Spese', path: '/statistiche/spese' },
  { id: 'storico', label: 'Storico', path: '/statistiche/storico' },
  { id: 'prezzi', label: 'Prezzi', path: '/statistiche/prezzi' },
]

export function Dashboard({ view }: { view: View }) {
  const { data, error, reload } = useDashboard()
  const navigate = useNavigate()
  return (
    <section className="page d-page">
      {view === 'voce' ? (
        <div className="page-head"><button className="d-back" onClick={() => navigate(-1)} aria-label="Indietro">‹ Indietro</button></div>
      ) : (
        <>
          <h1>Statistiche</h1>
          <nav className="d-seg d-views" aria-label="Viste">
            {VIEWS.map((v) => <NavLink key={v.id} to={v.path} end>{v.label}</NavLink>)}
          </nav>
        </>
      )}
      {error && <p className="error">Non riesco a caricare i dati: {error.message}</p>}
      {!data && !error && <p className="muted">Carico…</p>}
      {data && view === 'oggi' && <Overview d={data} reload={reload} />}
      {data && view === 'spese' && <Spend d={data} />}
      {data && view === 'storico' && <History d={data} />}
      {data && view === 'prezzi' && <PriceList d={data} />}
      {data && view === 'voce' && <ItemDetail d={data} />}
    </section>
  )
}
