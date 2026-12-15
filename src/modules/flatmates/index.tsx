import type { AppModule } from '../../app/module'
import { FlatmatesPage } from './FlatmatesPage'

// Modulo coinquilini: righe condivise e "chi deve cosa". Niente scheda: si apre da Altro e dagli scontrini.
export const flatmatesModule: AppModule = {
  id: 'flatmates',
  routes: [{ path: 'coinquilini', element: <FlatmatesPage /> }],
}
