import type { AppModule } from '../../app/module'
import { Placeholder } from '../../ui/Placeholder'

// Modulo dashboard: spesa per settimana/mese/catena/categoria, storico, grafici prezzi.
// Thread "Costruire dashboard spese e confronto prezzi".
export const dashboardModule: AppModule = {
  id: 'dashboard',
  routes: [{ path: 'statistiche', element: <Placeholder title="Statistiche" text="Spesa per settimana, mese, catena e categoria." /> }],
  tab: { path: 'statistiche', label: 'Statistiche', icon: '📊', order: 40 },
}
