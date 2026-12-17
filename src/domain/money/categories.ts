// Categorie della scheda Soldi: tutte le spese, separate dalle categorie alimentari degli scontrini.
import type { SpendCategory } from '../../data/types'

export interface SpendCategoryInfo { id: SpendCategory; label: string; icon: string }

export const SPEND_CATEGORIES: SpendCategoryInfo[] = [
  { id: 'spesa', label: 'Spesa', icon: '🛒' },
  { id: 'fuori', label: 'Mangiare fuori', icon: '☕' },
  { id: 'trasporti', label: 'Trasporti', icon: '🚆' },
  { id: 'casa', label: 'Casa', icon: '🏠' },
  { id: 'abbonamenti', label: 'Abbonamenti', icon: '🔁' },
  { id: 'svago', label: 'Svago', icon: '🎟️' },
  { id: 'salute', label: 'Salute', icon: '💊' },
  { id: 'altro', label: 'Altro', icon: '📦' },
]

const BY_ID = new Map(SPEND_CATEGORIES.map((c) => [c.id, c]))
export const spendCategory = (id: SpendCategory | null | undefined) => (id ? BY_ID.get(id) : undefined)
export const isSpendCategory = (v: unknown): v is SpendCategory => typeof v === 'string' && BY_ID.has(v as SpendCategory)
