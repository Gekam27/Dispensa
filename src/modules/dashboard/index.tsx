import type { AppModule } from '../../app/module'
import { Dashboard } from './lazy'
import { Navigate } from 'react-router-dom'

// Modulo dashboard: spesa per settimana/mese/catena/categoria e scheda di ogni voce (storico prezzi).
// Il riepilogo "oggi" sta in Home, lo storico scontrini nella scheda Scontrini, "dove costa meno" in Prezzi.
export const dashboardModule: AppModule = {
  id: 'dashboard',
  routes: [
    { path: 'statistiche', element: <Dashboard view="spese" /> },
    { path: 'statistiche/voce/:itemId', element: <Dashboard view="voce" /> },
    // Vecchi indirizzi (segnalibri): portano dove la vista vive adesso.
    { path: 'statistiche/spese', element: <Navigate to="/statistiche" replace /> },
    { path: 'statistiche/storico', element: <Navigate to="/scontrini" replace /> },
    { path: 'statistiche/prezzi', element: <Navigate to="/prezzi" replace /> },
  ],
  tab: { path: 'statistiche', label: 'Statistiche', icon: '📊', order: 40 },
}
