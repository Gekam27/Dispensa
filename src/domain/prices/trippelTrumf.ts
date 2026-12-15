// Giovedì Trippel-Trumf: alcuni giovedì l'anno il bonus Trumf passa dall'1% al 3%
// (4% con Trumf Kredittkort, 5% con kort + Trumf Pay) in Kiwi, Meny, Spar e Joker.
// NorgesGruppen annuncia la data solo la settimana stessa (app Trumf, SMS, e-mail),
// quindi le date qui sotto sono quelle "previste" dai siti di risparmio: l'utente
// conferma quella vera dall'app quando arriva l'avviso.

/** Date previste 2027 (bestekredittkortet.no, dicembre 2026). Non confermate da Trumf. */
export const EXPECTED_TRIPPEL_DATES = [
  '2027-01-14', '2027-02-18', '2027-03-18', '2027-04-22', '2027-05-13', '2027-06-24',
  '2027-08-26', '2027-09-23', '2027-10-21', '2027-11-18', '2027-12-02',
]

export interface TrippelDay {
  date: string // YYYY-MM-DD
  /** true se l'utente l'ha visto annunciato nell'app Trumf; false se solo previsto. */
  confirmed: boolean
  daysAway: number
}

const DAY = 86_400_000
const dayNum = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)

/** Data locale YYYY-MM-DD (non UTC: a mezzanotte in Norvegia è già il giorno dopo). */
export function localISODate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Il prossimo giovedì Trippel-Trumf da oggi (oggi compreso). Le date confermate
 * vincono; le previste contano solo se useExpected. Le date scartate dall'utente no.
 */
export function nextTrippelDay(
  today: string,
  opts: { confirmed: string[]; dismissed?: string[]; useExpected?: boolean; expected?: string[] },
): TrippelDay | null {
  const t = dayNum(today)
  const dismissed = new Set(opts.dismissed ?? [])
  const confirmed = new Set(opts.confirmed)
  const candidates = [
    ...opts.confirmed,
    ...(opts.useExpected === false ? [] : (opts.expected ?? EXPECTED_TRIPPEL_DATES).filter((d) => !confirmed.has(d))),
  ].filter((d) => !dismissed.has(d) && dayNum(d) >= t)
  candidates.sort()
  const date = candidates[0]
  return date ? { date, confirmed: confirmed.has(date), daysAway: dayNum(date) - t } : null
}

/** Una data è un giovedì? (Trippel-Trumf è sempre di giovedì.) */
export const isThursday = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay() === 4

/**
 * Quanto si risparmia aspettando il giovedì: differenza tra la lista di oggi e la stessa
 * lista col bonus Trumf alzato. Conviene aspettare solo se il giorno è vicino e il
 * risparmio passa la soglia; altrimenti si compra oggi.
 */
export function trippelAdvice(
  today: number,
  onTrippel: number,
  day: TrippelDay,
  opts: { maxWaitDays?: number; minSaving?: number } = {},
): { saving: number; wait: boolean } {
  const saving = Math.round((today - onTrippel) * 100) / 100
  const wait = day.daysAway > 0 && day.daysAway <= (opts.maxWaitDays ?? 7) && saving >= (opts.minSaving ?? 5)
  return { saving, wait }
}
