// Stato della schermata di correzione. Indipendente dalla UI: la vista mostra ReviewState
// e chiama queste funzioni pure a ogni azione. Ogni funzione restituisce un nuovo stato.

import type { NewLine, NewReceipt } from '../../../data/source'
import type { Unit } from '../../../data/types'
import { parseSize } from '../../../domain/units'
import { UNKNOWN_CHAIN } from './chains'
import { round2 } from './numbers'
import { summarize, type LineKind, type ParsedLine, type ParsedReceipt } from './parse'
import type { Suggestion } from './mapping'
import { formatMoney } from '../../../domain/currency'

export interface ReviewState {
  receipt: ParsedReceipt
  /** Voce proposta/scelta per ogni riga articolo, per id riga. */
  items: Record<string, Suggestion>
  /** Righe da guardare, le più dubbie prima. */
  toCheck: string[]
  canSave: boolean
  /** Perché non si può ancora salvare. */
  blockers: string[]
}

const NONE: Suggestion = { itemId: null, source: 'none', score: 0, needsConfirmation: true }
const hasItem = (s: Suggestion | undefined) => Boolean(s && (s.itemId || s.newItem))

export function startReview(receipt: ParsedReceipt, suggestions: Record<string, Suggestion>): ReviewState {
  return evaluate(receipt, suggestions)
}

function evaluate(receipt: ParsedReceipt, items: Record<string, Suggestion>): ReviewState {
  const toCheck = receipt.lines
    .filter((l) => l.flags.length > 0 || (l.kind === 'item' && (items[l.id]?.needsConfirmation ?? true)) || l.confidence < 0.7)
    .sort((a, b) => a.confidence - b.confidence)
    .map((l) => l.id)

  const blockers: string[] = []
  if (!receipt.lines.some((l) => l.kind === 'item')) blockers.push('Nessun articolo')
  if (!receipt.date) blockers.push('Manca la data')
  if (receipt.chainId === UNKNOWN_CHAIN) blockers.push('Scegli la catena')
  const unmapped = receipt.lines.filter((l) => l.kind === 'item' && !hasItem(items[l.id])).length
  if (unmapped) blockers.push(unmapped === 1 ? '1 articolo senza voce' : `${unmapped} articoli senza voce`)
  if (receipt.printedTotal == null) blockers.push('Scrivi il totale pagato')
  else if (!receipt.totalMatches && !receipt.mismatchAccepted) {
    blockers.push(`Differenza col totale: ${formatMoney(round2(receipt.computedTotal - receipt.printedTotal))}`)
  }
  return { receipt, items, toCheck, canSave: blockers.length === 0, blockers }
}

function recompute(state: ReviewState, patch: Partial<ParsedReceipt>, items = state.items): ReviewState {
  const r = { ...state.receipt, ...patch }
  // gli sconti sugli articoli si ricavano dalle righe sconto
  const lines = r.lines.map((l) => (l.kind === 'item' ? { ...l, discount: 0 } : l))
  for (const d of lines) {
    if (d.kind !== 'discount' || !d.attachedTo) continue
    const it = lines.find((l) => l.id === d.attachedTo)
    if (it) it.discount = round2(it.discount + d.amount)
  }
  return evaluate(summarize({ ...r, lines, warnings: [] }), items)
}

const signFor = (kind: LineKind, amount: number) => (kind === 'discount' || kind === 'pant_return' ? -Math.abs(amount) : Math.abs(amount))

/** Modifica una riga. Una riga modificata a mano conta come verificata. */
export function editLine(state: ReviewState, lineId: string, changes: Partial<Pick<ParsedLine, 'name' | 'amount' | 'qty' | 'unit' | 'unitPrice' | 'kind' | 'attachedTo'>>): ReviewState {
  const lines = state.receipt.lines.map((l) => {
    if (l.id !== lineId) return l
    const next = { ...l, ...changes }
    if (changes.amount !== undefined) next.amount = round2(Number(changes.amount) || 0)
    else if ((changes.qty !== undefined || changes.unitPrice !== undefined) && next.qty && next.unitPrice) next.amount = round2(next.qty * next.unitPrice)
    next.amount = signFor(next.kind, next.amount)
    if (next.kind !== 'discount' && next.kind !== 'pant') next.attachedTo = null
    return { ...next, confidence: 1, flags: [], userEdited: true }
  })
  const edited = lines.find((l) => l.id === lineId)
  let items = state.items
  if (edited?.kind === 'item' && !items[lineId]) items = { ...items, [lineId]: NONE }
  if (edited && edited.kind !== 'item' && items[lineId]) {
    items = { ...items }
    delete items[lineId]
  }
  return recompute(state, { lines }, items)
}

/** Toglie una riga (spazzatura OCR). Gli sconti attaccati restano, segnalati. */
export function deleteLine(state: ReviewState, lineId: string): ReviewState {
  const lines = state.receipt.lines
    .filter((l) => l.id !== lineId)
    .map((l) => (l.attachedTo === lineId ? { ...l, attachedTo: null, flags: [...l.flags, 'discount_without_item'] } : l))
  const items = { ...state.items }
  delete items[lineId]
  return recompute(state, { lines }, items)
}

/** Aggiunge una riga che l'OCR ha perso, dopo afterId (o in fondo). */
export function addLine(state: ReviewState, input: { name: string; amount: number; kind?: LineKind }, afterId?: string): ReviewState {
  const kind = input.kind ?? 'item'
  const maxN = state.receipt.lines.reduce((m, l) => Math.max(m, Number(l.id.replace(/\D/g, '')) || 0), 0)
  const line: ParsedLine = {
    id: `l${maxN + 1}`, kind, name: input.name, amount: signFor(kind, round2(input.amount)), qty: null, unit: null, unitPrice: null,
    discount: 0, attachedTo: null, raw: [], confidence: 1, flags: [], userEdited: true,
  }
  const lines = [...state.receipt.lines]
  const at = afterId ? lines.findIndex((l) => l.id === afterId) + 1 : 0
  lines.splice(at > 0 ? at : lines.length, 0, line)
  const items = kind === 'item' ? { ...state.items, [line.id]: NONE } : state.items
  return recompute(state, { lines }, items)
}

/** L'utente ha scelto/confermato la voce di una riga. */
export function setItem(state: ReviewState, lineId: string, choice: Pick<Suggestion, 'itemId' | 'newItem'>): ReviewState {
  const items = { ...state.items, [lineId]: { ...choice, source: 'remembered' as const, score: 1, needsConfirmation: false } }
  return evaluate(state.receipt, items)
}

/** "Conferma tutte": accetta le proposte con punteggio ≥ soglia. */
export function confirmSuggestions(state: ReviewState, threshold = 0.6): ReviewState {
  const items = Object.fromEntries(Object.entries(state.items).map(([id, s]) =>
    [id, hasItem(s) && s.needsConfirmation && s.score >= threshold ? { ...s, needsConfirmation: false } : s]))
  return evaluate(state.receipt, items)
}

export const setChain = (state: ReviewState, chainId: string) => recompute(state, { chainId })
export const setDate = (state: ReviewState, date: string | null) => recompute(state, { date })
export const setPrintedTotal = (state: ReviewState, total: number | null) => recompute(state, { printedTotal: total == null ? null : round2(total) })
/** L'utente ha visto la differenza e salva lo stesso. */
export const acceptMismatch = (state: ReviewState) => evaluate({ ...state.receipt, mismatchAccepted: true }, state.items)

/**
 * Righe per DataSource.saveReceipt. Gli sconti finiscono dentro line_total dell'articolo (discount è informativo,
 * positivo = corone risparmiate); il deposito pant è una riga is_pant; il buono vuoti va in receipts.pant.
 * @param itemIds id definitivi delle voci per riga (dopo aver creato le voci nuove)
 */
export function toSave(state: ReviewState, itemIds: Record<string, string | null>, extra: Partial<NewReceipt> = {}): { receipt: NewReceipt; lines: NewLine[] } {
  const r = state.receipt
  const purchased_at = `${r.date}T${r.time ?? '12:00'}:00`
  const lines: NewLine[] = []
  for (const l of r.lines) {
    if (l.kind === 'discount' && l.attachedTo && r.lines.some((x) => x.id === l.attachedTo)) continue // già nell'articolo
    if (l.kind === 'pant_return') continue
    const size = parseSize(l.name)
    const weighed = l.unit === 'kg' && l.qty != null
    lines.push({
      raw_name: l.name,
      item_id: l.kind === 'item' ? itemIds[l.id] ?? null : null,
      product_id: null,
      quantity: weighed ? l.qty! : l.qty ?? 1,
      unit_size: weighed ? null : size?.size ?? null,
      unit: (weighed ? 'kg' : size?.unit ?? 'pz') as Unit,
      line_total: round2(l.amount + (l.kind === 'item' ? l.discount : 0)),
      discount: l.kind === 'item' ? round2(-l.discount) : 0,
      is_pant: l.kind === 'pant',
    })
  }
  return {
    receipt: {
      chain_id: r.chainId,
      purchased_at: new Date(purchased_at).toISOString(),
      total: r.printedTotal ?? r.computedTotal,
      pant: round2(-r.pantReturned),
      status: 'confirmed',
      source: 'scan',
      ...extra,
    },
    lines,
  }
}
