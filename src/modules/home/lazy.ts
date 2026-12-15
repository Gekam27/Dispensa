// Pagine caricate solo quando servono: l'app si apre più in fretta.
import { lazy } from 'react'

export const Forecast = lazy(() => import('./Forecast').then((m) => ({ default: m.Forecast })))
export const Ghost = lazy(() => import('./Ghost').then((m) => ({ default: m.Ghost })))
export const Recap = lazy(() => import('./Recap').then((m) => ({ default: m.Recap })))
