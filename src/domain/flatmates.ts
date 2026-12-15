import type { LineShare, ReceiptLine } from '../data/types'
import { round2 } from './money'

/** Quote uguali: io + i coinquilini scelti. Due coinquilini → 1/3 a testa. */
export function equalShares(flatmateIds: string[]): Pick<LineShare, 'flatmate_id' | 'share'>[] {
  if (!flatmateIds.length) return []
  const share = Math.round((1 / (flatmateIds.length + 1)) * 10_000) / 10_000
  return flatmateIds.map((flatmate_id) => ({ flatmate_id, share }))
}

export interface Balance {
  flatmateId: string
  /** Quanto ti deve ancora (quote non saldate). */
  open: number
  /** Righe ancora aperte, dalla più recente. */
  lines: { lineId: string; receiptId: string; name: string; amount: number }[]
}

/** Chi deve cosa: per coinquilino, somma delle sue quote non saldate (sul prezzo pagato). */
export function balances(
  lines: Pick<ReceiptLine, 'id' | 'receipt_id' | 'raw_name' | 'line_total'>[],
  shares: Pick<LineShare, 'receipt_line_id' | 'flatmate_id' | 'share' | 'settled_at'>[],
): Map<string, Balance> {
  const byId = new Map(lines.map((l) => [l.id, l]))
  const out = new Map<string, Balance>()
  for (const s of shares) {
    if (s.settled_at) continue
    const l = byId.get(s.receipt_line_id)
    if (!l) continue
    const b = out.get(s.flatmate_id) ?? { flatmateId: s.flatmate_id, open: 0, lines: [] }
    const amount = round2(l.line_total * s.share)
    b.open = round2(b.open + amount)
    b.lines.push({ lineId: l.id, receiptId: l.receipt_id, name: l.raw_name, amount })
    out.set(s.flatmate_id, b)
  }
  return out
}

/** La mia parte di una riga condivisa. */
export function myPart(lineTotal: number, shares: Pick<LineShare, 'share'>[]): number {
  // Si tolgono le quote già arrotondate, così io + loro = totale esatto.
  return round2(lineTotal - shares.reduce((s, x) => s + round2(lineTotal * x.share), 0))
}
