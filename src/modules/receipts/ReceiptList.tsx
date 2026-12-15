import { Link } from 'react-router-dom'
import { DashView } from '../dashboard/Dashboard'

/** Scheda Scontrini: storico per mese, con ricerca, righe di ogni scontrino e cancellazione. */
export function ReceiptList() {
  return (
    <section className="page">
      <header className="page-head">
        <h1>Scontrini</h1>
        <Link className="btn btn-primary" to="/scontrini/nuovo">📷 Scansiona</Link>
      </header>
      <DashView view="storico" />
    </section>
  )
}
