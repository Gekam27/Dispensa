import type { ReactNode } from 'react'

/**
 * Contratto dei moduli (scontrini, prezzi, dashboard...). Ogni modulo vive in src/modules/<id>/
 * ed esporta un AppModule da index.tsx; la shell monta le sue rotte e, se c'è, la sua scheda.
 */
export interface AppModule {
  id: string
  /** Rotte relative alla radice dell'app, es. { path: 'scontrini/nuovo', element: <Scan /> }. */
  routes: { path: string; element: ReactNode }[]
  /** Scheda nella barra in basso (al massimo 5 in tutto). */
  tab?: { path: string; label: string; icon: string; order: number }
}
