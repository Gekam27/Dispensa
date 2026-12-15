import type { AppModule } from '../../app/module'
import { PricePrefsPage } from './PricePrefsPage'
import { PricesPage } from './PricesPage'

// Modulo prezzi: prezzi base da API gratuita (Kassalapp), "dove costa meno", lista spesa divisa per catena.
// Calcoli in src/domain/prices, sync giornaliero in scripts/sync-prezzi.ts.
export const pricesModule: AppModule = {
  id: 'prices',
  routes: [
    { path: 'prezzi', element: <PricesPage /> },
    { path: 'prezzi/impostazioni', element: <PricePrefsPage /> },
  ],
  tab: { path: 'prezzi', label: 'Prezzi', icon: '🏷️', order: 30 },
}
