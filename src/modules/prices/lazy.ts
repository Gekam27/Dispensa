// Pagine caricate solo quando servono: l'app si apre più in fretta.
import { lazy } from 'react'

export const PricesPage = lazy(() => import('./PricesPage').then((m) => ({ default: m.PricesPage })))
