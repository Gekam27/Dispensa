// Valuta mostrata negli importi, scelta in Impostazioni: una per la Spesa (scontrini, prezzi,
// cucina, Home) e una per Soldi. È solo l'etichetta: i numeri non vengono convertiti.
// Sta sul dispositivo (localStorage, letta in modo sincrono dai formattatori) e in home_state
// (jsonb, niente migrazione) così segue l'utente su ogni dispositivo.
export type Valuta = 'NOK' | 'EUR' | 'USD' | 'SEK' | 'DKK' | 'GBP' | 'CHF'
export type LatoValuta = 'spesa' | 'soldi'
export type Valute = Record<LatoValuta, Valuta>

export const VALUTE: { id: Valuta; label: string }[] = [
  { id: 'NOK', label: 'Corona norvegese (kr)' },
  { id: 'EUR', label: 'Euro (€)' },
  { id: 'USD', label: 'Dollaro USA ($)' },
  { id: 'SEK', label: 'Corona svedese (kr)' },
  { id: 'DKK', label: 'Corona danese (kr)' },
  { id: 'GBP', label: 'Sterlina (£)' },
  { id: 'CHF', label: 'Franco svizzero (CHF)' },
]

/** Simbolo e posizione: "12,50 kr", "12,50 €", "$12,50". */
const SIMBOLI: Record<Valuta, { s: string; prima: boolean }> = {
  NOK: { s: 'kr', prima: false },
  SEK: { s: 'kr', prima: false },
  DKK: { s: 'kr', prima: false },
  EUR: { s: '€', prima: false },
  CHF: { s: 'CHF', prima: false },
  USD: { s: '$', prima: true },
  GBP: { s: '£', prima: true },
}

export const DEFAULT_VALUTE: Valute = { spesa: 'NOK', soldi: 'NOK' }
const KEY = 'dispensa.valute'

export const isValuta = (v: unknown): v is Valuta => typeof v === 'string' && v in SIMBOLI

function leggi(): Valute {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
    const v = raw ? (JSON.parse(raw) as Partial<Valute>) : {}
    return { spesa: isValuta(v.spesa) ? v.spesa : 'NOK', soldi: isValuta(v.soldi) ? v.soldi : 'NOK' }
  } catch {
    return { ...DEFAULT_VALUTE }
  }
}

let valute: Valute = leggi()
const ascoltatori = new Set<() => void>()

export const getValute = (): Valute => valute
export const valutaDi = (lato: LatoValuta): Valuta => valute[lato]

/** Cambia la valuta sul dispositivo e ridisegna l'app. Il salvataggio in home_state lo fa chi chiama. */
export function setValute(patch: Partial<Valute>) {
  const next = { ...valute }
  for (const lato of ['spesa', 'soldi'] as const) if (isValuta(patch[lato])) next[lato] = patch[lato]
  if (next.spesa === valute.spesa && next.soldi === valute.soldi) return
  valute = next
  try { localStorage.setItem(KEY, JSON.stringify(valute)) } catch { /* modalità privata: resta in memoria */ }
  ascoltatori.forEach((f) => f())
}

/** Avvisa quando cambiano le valute (per ridisegnare l'app, vedi src/ui/useValute.ts). */
export function iscriviValute(f: () => void) {
  ascoltatori.add(f)
  return () => { ascoltatori.delete(f) }
}

/** Simbolo della valuta di un lato, per le etichette ("Importo (€)"). */
export const simbolo = (lato: LatoValuta) => SIMBOLI[valute[lato]].s

const n0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 })
const n2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Numero già formattato + simbolo nel posto giusto. */
export function conSimbolo(numero: string, lato: LatoValuta): string {
  const { s, prima } = SIMBOLI[valute[lato]]
  if (!prima) return `${numero} ${s}`
  return numero.startsWith('-') || numero.startsWith('−') ? `${numero[0]}${s}${numero.slice(1)}` : `${s}${numero}`
}

/** "1.378,93 kr" (o €, $…) con due decimali. */
export const formatMoney = (n: number, lato: LatoValuta = 'spesa') => conSimbolo(n2.format(n), lato)
/** "1.379 kr": arrotondato all'unità. */
export const formatMoney0 = (n: number, lato: LatoValuta = 'spesa') => conSimbolo(n0.format(Math.round(n)), lato)
