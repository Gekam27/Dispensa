import type { AppModule } from '../../app/module'
import { Dashboard } from './Dashboard'

// Modulo dashboard: budget, "ti serve", "potevi pagare meno", spesa per settimana/mese/catena/categoria,
// storico scontrini, dove costa meno e storico prezzi per voce.
export const dashboardModule: AppModule = {
  id: 'dashboard',
  routes: [
    { path: 'statistiche', element: <Dashboard view="oggi" /> },
    { path: 'statistiche/spese', element: <Dashboard view="spese" /> },
    { path: 'statistiche/storico', element: <Dashboard view="storico" /> },
    { path: 'statistiche/prezzi', element: <Dashboard view="prezzi" /> },
    { path: 'statistiche/voce/:itemId', element: <Dashboard view="voce" /> },
  ],
  tab: { path: 'statistiche', label: 'Statistiche', icon: '📊', order: 40 },
}
