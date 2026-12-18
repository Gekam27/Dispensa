// Controllo cassa: trova sullo scontrino le righe battute due volte e i prezzi sopra
// quello a scaffale (storico Kassalapp del giorno dell'acquisto).

import type { Product, Receipt, ReceiptLine } from '../../data/types'
import { rawKey } from '../normalize.ts'
import { round2 } from '../money.ts'
import { formatMoney } from '../currency.ts'

export interface ShelfPoint {
  product_id: string
  chain_id: string
  day: string
  price: number
}

export type CheckKind = 'doppia' | 'sovrapprezzo' | 'sovrapprezzo-probabile'

export interface CheckIssue {
  kind: CheckKind
  lineIds: string[]
  rawName: string
  paid: number
  /** Prezzo a scaffale (per confezione) o, per 'probabile', il massimo noto per quel formato. */
  expected: number | null
  /** Quanto potresti farti rendere. */
  excess: number
  message: string
}

type Line = Pick<ReceiptLine, 'id' | 'position' | 'raw_name' | 'item_id' | 'product_id' | 'quantity' | 'unit_size' | 'line_total' | 'is_pant'>

export interface CheckOptions {
  /** Giorni massimi tra prezzo a scaffale e acquisto. */
  maxAgeDays?: number
  /** Scarto minimo per segnalare, in kr. */
  minExcess?: number
}

const DAY = 86_400_000

/** Prezzo a scaffale del prodotto in quella catena il giorno dell'acquisto (o poco prima). */
export function shelfPriceOn(history: ShelfPoint[], productId: string, chainId: string, day: string, maxAgeDays = 14): ShelfPoint | null {
  let best: ShelfPoint | null = null
  for (const h of history) {
    if (h.product_id !== productId || h.chain_id !== chainId || h.day > day) continue
    if ((Date.parse(day) - Date.parse(h.day)) / DAY > maxAgeDays) continue
    if (!best || h.day > best.day) best = h
  }
  return best
}

const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6

export function checkReceipt(
  receipt: Pick<Receipt, 'chain_id' | 'purchased_at'>,
  lines: Line[],
  products: Pick<Product, 'id' | 'item_id' | 'unit_size'>[],
  history: ShelfPoint[],
  opts: CheckOptions = {},
): CheckIssue[] {
  const maxAge = opts.maxAgeDays ?? 14
  const minExcess = opts.minExcess ?? 1
  const day = receipt.purchased_at.slice(0, 10)
  const issues: CheckIssue[] = []
  const sorted = [...lines].sort((a, b) => a.position - b.position)
  const key = (l: Line) => rawKey(l.raw_name)

  // 1. Doppie battiture: stessa riga, stesso importo, una dopo l'altra, senza storno.
  const voided = new Set(sorted.filter((l) => l.line_total < 0 && !l.is_pant).map(key))
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]
    const b = sorted[i]
    if (a.is_pant || b.is_pant || a.line_total <= 0) continue
    if (key(a) !== key(b) || Math.abs(a.line_total - b.line_total) > 0.005 || voided.has(key(a))) continue
    if (issues.some((x) => x.kind === 'doppia' && x.lineIds.includes(a.id))) continue
    issues.push({
      kind: 'doppia', lineIds: [a.id, b.id], rawName: a.raw_name, paid: b.line_total, expected: null, excess: b.line_total,
      message: `"${a.raw_name}" è battuto due volte di fila. Se ne hai preso uno solo, ti spettano ${fmt(b.line_total)}.`,
    })
  }

  // 2. Prezzo sopra lo scaffale.
  for (const l of sorted) {
    if (l.is_pant || l.line_total <= 0 || !(l.quantity > 0)) continue
    if (l.product_id) {
      if (!isWhole(l.quantity)) continue
      const shelf = shelfPriceOn(history, l.product_id, receipt.chain_id, day, maxAge)
      if (!shelf) continue
      const each = l.line_total / l.quantity
      const excess = round2((each - shelf.price) * l.quantity)
      if (excess >= minExcess && each > shelf.price * 1.02) {
        issues.push({
          kind: 'sovrapprezzo', lineIds: [l.id], rawName: l.raw_name, paid: l.line_total, expected: round2(shelf.price * l.quantity), excess,
          message: `"${l.raw_name}": pagato ${fmt(each)} al pezzo, a scaffale costava ${fmt(shelf.price)}. Differenza ${fmt(excess)}.`,
        })
      }
      continue
    }
    // Senza prodotto preciso: confronto prudente col formato più caro noto per quella voce.
    if (!l.item_id || !l.unit_size) continue
    const paidPerUnit = l.line_total / (l.quantity * l.unit_size)
    let maxPerUnit = 0
    for (const p of products) {
      if (p.item_id !== l.item_id || !p.unit_size) continue
      const shelf = shelfPriceOn(history, p.id, receipt.chain_id, day, maxAge)
      if (shelf) maxPerUnit = Math.max(maxPerUnit, shelf.price / p.unit_size)
    }
    if (!maxPerUnit) continue
    const expected = round2(maxPerUnit * l.unit_size * l.quantity)
    const excess = round2(l.line_total - expected)
    if (excess >= Math.max(minExcess, 2) && paidPerUnit > maxPerUnit * 1.05) {
      issues.push({
        kind: 'sovrapprezzo-probabile', lineIds: [l.id], rawName: l.raw_name, paid: l.line_total, expected, excess,
        message: `"${l.raw_name}": hai pagato più del prodotto più caro di questa voce a scaffale (al massimo ${fmt(expected)}). Controlla il cartellino.`,
      })
    }
  }
  return issues
}

export const totalExcess = (issues: CheckIssue[]) => round2(issues.reduce((s, i) => s + i.excess, 0))

const fmt = (n: number) => formatMoney(n, 'spesa')
