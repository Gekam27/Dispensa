import type { AppModule } from '../../app/module'
import { Domenica } from './Domenica'
import { VeroSconto } from './VeroSconto'

// Modulo risparmio: "Vero sconto?" (finti sconti e confezioni rimpicciolite) e "Tassa della domenica".
// Il controllo cassa vive nel dettaglio scontrino (CheckoutCheck). Calcoli in src/domain/savings,
// dati in ./data.ts (tabelle della migrazione 0004), sync in scripts/sync-prezzi.ts e scripts/sync-negozi.ts.
export const savingsModule: AppModule = {
  id: 'savings',
  routes: [
    { path: 'prezzi/vero-sconto', element: <VeroSconto /> },
    { path: 'domenica', element: <Domenica /> },
  ],
}
