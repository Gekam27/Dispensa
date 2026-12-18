import type { Chain, LoyaltySetting, ReceiptLine, UserSettings } from '../data/types'

import { formatMoney } from './currency.ts'

/**
 * "1.378,93 kr": importo della Spesa (scontrini, prezzi, cucina, Home) nella valuta scelta
 * in Impostazioni (corone di default). Il nome resta storico: non converte niente.
 */
export const formatNOK = (n: number) => formatMoney(n, 'spesa')
/** Come formatNOK ma nella valuta della scheda Soldi. */
export const formatSoldi = (n: number) => formatMoney(n, 'soldi')

/** Testo bianco o scuro sopra il colore di una catena, quello che si legge meglio (WCAG). */
export function inkOn(hex: string | null | undefined): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')
  if (!m) return '#fff'
  const n = parseInt(m[1], 16)
  const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  // contrasto con bianco (1.05/(L+.05)) contro contrasto con quasi nero #1d2420 (L≈0.016)
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.066 ? '#fff' : '#1d2420'
}

/** Stile di un'etichetta catena: colore della catena e testo leggibile. */
export const chainChip = (color: string | null | undefined) => ({ background: color ?? undefined, color: inkOn(color) })

export const round2 = (n: number) => Math.round(n * 100) / 100

/** Percentuale fedeltà (Trumf, Æ, Coop) che vale per una catena. */
export function loyaltyPercent(chain: Pick<Chain, 'loyalty_program'> | undefined, loyalty: LoyaltySetting[]): number {
  if (!chain?.loyalty_program) return 0
  return loyalty.find((l) => l.program === chain.loyalty_program)?.percent ?? 0
}

/** Prezzo reale dopo il bonus fedeltà. */
export const realPrice = (amount: number, percent: number) => round2(amount * (1 - percent / 100))

/**
 * Spesa vera di uno scontrino: somma delle righe che non sono pant, al netto del bonus.
 * Con pant_mode 'ignore' le righe pant contano come spesa normale.
 */
export function receiptSpend(
  lines: Pick<ReceiptLine, 'line_total' | 'is_pant'>[],
  loyaltyPct: number,
  pantMode: UserSettings['pant_mode'] = 'subtract',
): number {
  const sum = lines.filter((l) => pantMode === 'ignore' || !l.is_pant).reduce((s, l) => s + l.line_total, 0)
  return realPrice(sum, loyaltyPct)
}
