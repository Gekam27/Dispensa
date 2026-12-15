import type { AppModule } from '../../app/module'
import { Placeholder } from '../../ui/Placeholder'

// Modulo prezzi: prezzi base da API gratuita (Kassalapp), "dove costa meno", lista spesa divisa per catena.
// Thread "Collegare prezzi base da API gratuita".
export const pricesModule: AppModule = {
  id: 'prices',
  routes: [{ path: 'prezzi', element: <Placeholder title="Prezzi" text="Dove costa meno ogni voce, al kg o al litro." /> }],
  tab: { path: 'prezzi', label: 'Prezzi', icon: '🏷️', order: 30 },
}
