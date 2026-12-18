import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DashView } from '../dashboard/Dashboard'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { QueueBanner } from './QueueBanner'
import { Ink } from '../../ui/ink'

/** Scheda Scontrini: coda offline, poi storico per mese con ricerca, righe di ogni scontrino e cancellazione. */
export function ReceiptList() {
  const [version, setVersion] = useState(0)
  return (
    <section className="page">
      <header className="page-head">
        <h1>Scontrini</h1>
        <Link className="btn btn-primary" to="/scontrini/nuovo"><Ink name="camera" size={20} /> Scansiona</Link>
      </header>
      <QueueBanner onSent={() => { invalidateDashboard(); setVersion((v) => v + 1) }} />
      <DashView key={version} view="storico" />
    </section>
  )
}
