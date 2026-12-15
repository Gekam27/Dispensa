// Preferenze dei prezzi salvate sul dispositivo (localStorage): niente migrazione da far
// girare a mano. Tempo, tragitti, Trippel-Trumf, bonus di categoria e promemoria offerte.

import { DEFAULT_CATEGORY_BONUSES, DEFAULT_REMINDERS, type CategoryBonusSetting } from '../../domain/prices/offers'

export interface PricePrefs {
  /** Quanto vale un'ora del tuo tempo (kr). 0 = il tempo non conta. */
  hourlyValue: number
  /** Minuti di tragitto andata e ritorno per catena. */
  travelMinutes: Record<string, number>
  trippel: {
    /** % Trumf nei giorni Trippel: 3, 4 con Trumf Kredittkort, 5 con kort + Trumf Pay. */
    percent: number
    /** Date viste annunciate nell'app Trumf. */
    confirmed: string[]
    /** Date previste che l'utente ha tolto (es. annullate). */
    dismissed: string[]
    useExpected: boolean
  }
  categoryBonuses: CategoryBonusSetting[]
  /** id promemoria → settimana ISO in cui è stato fatto. */
  remindersDone: Record<string, string>
  remindersOn: boolean
}

export const PREFS_KEY = 'dispensa.prezzi-preferenze'

export const DEFAULT_PREFS: PricePrefs = {
  hourlyValue: 0,
  travelMinutes: {},
  trippel: { percent: 3, confirmed: [], dismissed: [], useExpected: true },
  categoryBonuses: DEFAULT_CATEGORY_BONUSES,
  remindersDone: {},
  remindersOn: true,
}

export function loadPrefs(): PricePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return structuredClone(DEFAULT_PREFS)
    const p = JSON.parse(raw) as Partial<PricePrefs>
    // Bonus nuovi aggiunti in una versione successiva: li aggiunge spenti.
    const saved = p.categoryBonuses ?? []
    const bonuses = [...saved, ...DEFAULT_CATEGORY_BONUSES.filter((d) => !saved.some((b) => b.id === d.id))]
    return {
      ...structuredClone(DEFAULT_PREFS),
      ...p,
      trippel: { ...DEFAULT_PREFS.trippel, ...p.trippel },
      categoryBonuses: bonuses,
    }
  } catch {
    return structuredClone(DEFAULT_PREFS)
  }
}

export function savePrefs(p: PricePrefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p))
}

export const REMINDERS = DEFAULT_REMINDERS
