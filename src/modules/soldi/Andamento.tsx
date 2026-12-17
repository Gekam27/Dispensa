import { DashView } from '../dashboard/Dashboard'
import { SoldiHead } from './SoldiPage'

/** Soldi › Andamento: le vecchie Statistiche (spesa per settimana/mese, catena, categoria, inflazione). */
export function Andamento() {
  return (
    <section className="page">
      <SoldiHead add={false} />
      <DashView view="spese" />
    </section>
  )
}
