import type { AppModule } from '../../app/module'
import { AddPayment, Andamento, PaymentSetup, SoldiPage } from './lazy'

// Modulo Soldi: tutte le spese del mese (pagamenti Apple Pay automatici, a mano, scontrini senza pagamento),
// buste per categoria e "Da sistemare". Andamento = le vecchie Statistiche. L'id "savings" è del modulo Risparmio.
export const soldiModule: AppModule = {
  id: 'soldi',
  routes: [
    { path: 'soldi', element: <SoldiPage /> },
    { path: 'soldi/andamento', element: <Andamento /> },
    { path: 'soldi/nuovo', element: <AddPayment /> },
    { path: 'soldi/collega', element: <PaymentSetup /> },
  ],
  tab: { path: 'soldi', label: 'Soldi', icon: '💳', order: 40 },
}
