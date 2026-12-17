// Importo di un pagamento dal testo che passa l'iPhone ("312,50 kr", "kr 1 234,50", "NOK 1,234.50", "100,-").
// Gemello di private.parse_amount in supabase/migrations/0009_soldi.sql: stessi casi (amountCases.ts).
// Solo regex fisse: niente costruito dal testo che arriva.

/** Oltre questa cifra (in valore assoluto) il database rifiuta il pagamento. */
export const MAX_AMOUNT = 50_000

export type Currency = 'NOK' | 'EUR' | 'USD' | 'SEK' | 'DKK' | 'GBP'

const FOREIGN: [RegExp, Currency][] = [
  [/EUR|€/, 'EUR'], [/USD|\$/, 'USD'], [/SEK/, 'SEK'], [/DKK/, 'DKK'], [/GBP|£/, 'GBP'],
]

export interface ParsedAmount {
  /** Importo letto (anche in valuta estera); null se non c'è un numero. */
  amount: number | null
  currency: Currency
  /** Importo in corone; null se non si legge o se la valuta non è la corona (va sistemato a mano). */
  nok: number | null
}

export function parseAmount(raw: string | null | undefined): ParsedAmount {
  const s0 = (raw ?? '').slice(0, 40).replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\u2212/g, '-').toUpperCase()
  const currency = FOREIGN.find(([re]) => re.test(s0))?.[1] ?? 'NOK'
  const s1 = s0.replace(/[.,]-/g, '')
  const neg = s1.includes('-')
  const s = s1.replace(/[^0-9.,]/g, '')
  if (!/[0-9]/.test(s)) return { amount: null, currency, nok: null }
  const m = /^(.*)[.,]([0-9]{1,2})$/.exec(s)
  let digits = m ? m[1].replace(/[^0-9]/g, '') + '.' + m[2] : s.replace(/[^0-9]/g, '')
  if (digits.startsWith('.')) digits = '0' + digits
  const amount = (neg ? -1 : 1) * Number(digits)
  return { amount, currency, nok: currency === 'NOK' ? amount : null }
}

/** Solo le corone (o null). */
export const amountNok = (raw: string | null | undefined) => parseAmount(raw).nok
