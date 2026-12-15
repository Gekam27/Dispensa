import type { AppModule } from '../../app/module'
import { KitchenPage } from './KitchenPage'

// Modulo cucina: "menu al contrario" dai prezzi scesi e Indice Nonna (ingredienti italiani + sostituti norvegesi).
// Calcoli in src/domain/cucina. Niente scheda (la barra è piena): si apre da Home, Prezzi e Altro.
export const cucinaModule: AppModule = {
  id: 'cucina',
  routes: [
    { path: 'cucina', element: <KitchenPage view="menu" /> },
    { path: 'cucina/nonna', element: <KitchenPage view="nonna" /> },
  ],
}
