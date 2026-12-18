import { Navigate } from 'react-router-dom'
import type { AppModule } from '../../app/module'
import { AddPayment, BudgetPage, CategoriesPage, CategoryPage, PaymentSetup, RecurringPage, SoldiPage, SpesaStats, StatsPage } from './lazy'

// Modulo Soldi: l'app di budgeting. Tutte le spese e le entrate del mese (Apple Pay automatici, a mano,
// spese fisse, scontrini senza pagamento), budget totale + buste per categoria, categorie tue, statistiche.
// L'id "savings" è del modulo Risparmio.
export const soldiModule: AppModule = {
  id: 'soldi',
  routes: [
    { path: 'soldi', element: <SoldiPage /> },
    { path: 'soldi/nuovo', element: <AddPayment /> },
    { path: 'soldi/collega', element: <PaymentSetup /> },
    { path: 'soldi/budget', element: <BudgetPage /> },
    { path: 'soldi/categorie', element: <CategoriesPage /> },
    { path: 'soldi/categoria/:id', element: <CategoryPage /> },
    { path: 'soldi/fisse', element: <RecurringPage /> },
    // Vecchio indirizzo: l'andamento della spesa ora è in Statistiche › Spesa.
    { path: 'soldi/andamento', element: <Navigate to="/statistiche/spesa" replace /> },
  ],
  tab: { path: 'soldi', label: 'Soldi', icon: '💳', order: 40 },
}

/** Scheda Statistiche: i grafici dei soldi (e, nel secondo segmento, quelli della spesa). */
export const statsModule: AppModule = {
  id: 'statistiche',
  routes: [
    { path: 'statistiche', element: <StatsPage /> },
    { path: 'statistiche/spesa', element: <SpesaStats /> },
  ],
  tab: { path: 'statistiche', label: 'Statistiche', icon: '📊', order: 50 },
}
