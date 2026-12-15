// Pagine caricate solo quando servono: l'app si apre più in fretta.
import { lazy } from 'react'

export const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })))
