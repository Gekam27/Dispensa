import type { Chain, LoyaltySetting, ReceiptLine, UserSettings } from '../data/types'

const nok = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'NOK', maximumFractionDigits: 2 })
export const formatNOK = (n: number) => nok.format(n)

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
