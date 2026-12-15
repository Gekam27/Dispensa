// Bonus per categoria e promemoria per le offerte da attivare nelle app delle catene.
// Valori di partenza da smartepenger.no (nov 2025) e bestekredittkortet.no (dic 2026):
// cambiano spesso, per questo l'utente li accende e li corregge in Impostazioni prezzi.

import type { CategoryBonus } from './baseline'

export interface CategoryBonusSetting extends CategoryBonus {
  id: string
  label: string
  enabled: boolean
}

export const DEFAULT_CATEGORY_BONUSES: CategoryBonusSetting[] = [
  { id: 'kiwi-pluss-fv', label: 'Kiwi Pluss: frutta e verdura', chainId: 'kiwi', categoryId: 'frutta-verdura', percent: 15, enabled: false },
  { id: 'ae-fv', label: 'Æ (Rema 1000): frutta e verdura', chainId: 'rema', categoryId: 'frutta-verdura', percent: 10, enabled: false },
  { id: 'coop-extra-fv', label: 'Coop Extra: frutta e verdura (app Coop)', chainId: 'coop-extra', categoryId: 'frutta-verdura', percent: 11, enabled: false },
]

export interface OfferReminder {
  id: string
  chainIds: string[]
  text: string
}

/** Cose da fare nell'app prima di andare: valgono solo se attivate prima della cassa. */
export const DEFAULT_REMINDERS: OfferReminder[] = [
  { id: 'ae', chainIds: ['rema'], text: 'App Æ: scegli le 8 frutta e verdura al 25% della settimana e guarda i tuoi prezzi personali.' },
  { id: 'kiwi', chainIds: ['kiwi'], text: 'App Trumf / Kiwi Pluss: controlla che Kiwi Pluss sia attivo e guarda i bonus della settimana.' },
  { id: 'meny', chainIds: ['meny'], text: 'Meny Mer: scegli i prodotti al 20% della settimana.' },
  { id: 'joker', chainIds: ['joker'], text: 'App Joker: attiva i coupon.' },
  {
    id: 'coop',
    chainIds: ['coop-extra', 'coop-prix', 'coop-mega', 'obs', 'coop-marked'],
    text: 'App Coop: attiva le offerte della settimana e controlla il consenso per il bonus su frutta e verdura.',
  },
]

/** Settimana ISO, es. "2026-W51": i promemoria si spuntano una volta a settimana. */
export function isoWeek(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`)
  const day = (d.getUTCDay() + 6) % 7 // lun = 0
  d.setUTCDate(d.getUTCDate() - day + 3) // giovedì della stessa settimana
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86_400_000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Promemoria per le catene del piano, con lo stato "fatto" di questa settimana. */
export function remindersFor(
  chainIds: string[],
  reminders: OfferReminder[],
  done: Record<string, string>,
  today: string,
): (OfferReminder & { done: boolean })[] {
  const week = isoWeek(today)
  const set = new Set(chainIds)
  return reminders.filter((r) => r.chainIds.some((c) => set.has(c))).map((r) => ({ ...r, done: done[r.id] === week }))
}

export const activeBonuses = (bonuses: CategoryBonusSetting[]): CategoryBonus[] =>
  bonuses.filter((b) => b.enabled && b.percent > 0).map(({ chainId, categoryId, percent }) => ({ chainId, categoryId, percent }))
