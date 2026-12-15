import type { AppModule } from '../../app/module'
import { Forecast } from './Forecast'
import { Ghost } from './Ghost'
import { Recap } from './Recap'

// Modulo Home: le pagine che partono dalla Home (scontrino previsto, spesa fantasma, riepilogo settimanale).
// La Home stessa è src/pages/Home.tsx; niente scheda: ci si arriva dalle sue schede.
export const homeModule: AppModule = {
  id: 'home',
  routes: [
    { path: 'previsione', element: <Forecast /> },
    { path: 'spesa-fantasma', element: <Ghost /> },
    { path: 'riepilogo', element: <Recap /> },
  ],
}
