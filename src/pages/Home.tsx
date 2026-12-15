import { Link } from 'react-router-dom'
import { isDemo } from '../lib/supabase'
import { DashView } from '../modules/dashboard/Dashboard'

/** Home: scansione in un tocco, poi budget del mese, cosa ti serve e dove potevi pagare meno. */
export function Home() {
  return (
    <section className="page">
      {isDemo && <p className="banner">Modalità demo: dati di prova, niente viene salvato.</p>}
      <h1>Dispensa</h1>
      <Link className="btn btn-primary btn-block" to="/scontrini/nuovo">📷 Scansiona uno scontrino</Link>
      <DashView view="oggi" />
    </section>
  )
}
