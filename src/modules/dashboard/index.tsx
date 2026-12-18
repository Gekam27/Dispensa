import type { AppModule } from '../../app/module'
import { Dashboard } from './lazy'
import { Navigate } from 'react-router-dom'

// Modulo dashboard: spesa per settimana/mese/catena/categoria e scheda di ogni voce (storico prezzi).
// Il riepilogo "oggi" sta in Home, lo storico scontrini nella scheda Scontrini, "dove costa meno" in Prezzi.
// La vista "spese" ora vive in Statistiche › Spesa (modulo soldi, scheda Statistiche).
export const dashboardModule: AppModule = {
  id: 'dashboard',
  routes: [
    { path: 'statistiche/voce/:itemId', element: <Dashboard view="voce" /> },
    // Vecchi indirizzi (segnalibri): portano dove la vista vive adesso.
    { path: 'statistiche/spese', element: <Navigate to="/statistiche/spesa" replace /> },
    { path: 'statistiche/storico', element: <Navigate to="/scontrini" replace /> },
    { path: 'statistiche/prezzi', element: <Navigate to="/prezzi" replace /> },
  ],
}
