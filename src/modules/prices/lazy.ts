// Pagine caricate solo quando servono: l'app si apre più in fretta.
import { lazy } from 'react'

export const PricesPage = lazy(() => import('./PricesPage').then((m) => ({ default: m.PricesPage })))
export const PricePrefsPage = lazy(() => import('./PricePrefsPage').then((m) => ({ default: m.PricePrefsPage })))
