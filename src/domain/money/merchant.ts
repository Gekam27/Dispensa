// Nome dell'esercente → chiave stabile per le regole ("REMA 1000 SOLSIDEN" → "rema 1000 solsiden",
// "SumUp *Kafé Lyche" → "kafe lyche", "WIDERØE" → "wideroe"). Solo sostituzioni fisse.

/** Prefissi dei terminali di pagamento: non dicono niente del negozio. */
const PROCESSORS = new Set(['sumup', 'zettle', 'izettle', 'sq', 'pp', 'paypal', 'vipps', 'klarna', 'nets', 'bambora', 'payex', 'stripe', 'adyen'])

export function normalizeMerchant(raw: string | null | undefined): string {
  let s = (raw ?? '').slice(0, 120).toLowerCase()
  s = s.replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ß/g, 'ss')
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '') // å → a, é → e
  s = s.replace(/[^a-z0-9]+/g, ' ').trim()
  const words = s.split(' ').filter(Boolean)
  while (words.length > 1 && PROCESSORS.has(words[0])) words.shift()
  // numeri lunghi (terminale, ordine, telefono): cambiano a ogni pagamento
  return words.filter((w) => !/^[0-9]{5,}$/.test(w)).join(' ').slice(0, 80)
}

/** Vero se la frase (già normalizzata) compare come parole intere nella chiave. */
export const hasPhrase = (key: string, phrase: string) => ` ${key} `.includes(` ${phrase} `)
