// Testo OCR di uno scontrino norvegese → righe strutturate. Funzioni pure: girano uguali nel browser e nei test.

import { chainRule, detectChain, discountPatterns, type ChainRule } from './chains'
import { parseDecimal, parseMoney, round2, splitTrailingMoney } from './numbers'

export type LineKind = 'item' | 'discount' | 'pant' | 'pant_return'

export interface ParsedLine {
  id: string
  kind: LineKind
  name: string
  /** Totale della riga in corone (negativo per sconti e buono vuoti). */
  amount: number
  /** Pezzi o kg. */
  qty: number | null
  unit: 'stk' | 'kg' | null
  unitPrice: number | null
  /** Sconti attaccati a questo articolo (≤ 0). */
  discount: number
  /** Per sconti e pant: l'articolo a cui si riferiscono. */
  attachedTo: string | null
  raw: string[]
  /** 0..1, da OCR e da quanto bene si è letta la riga. */
  confidence: number
  /** Motivi per evidenziare la riga nella schermata di correzione. */
  flags: string[]
  userEdited?: boolean
}

export interface ParsedReceipt {
  chainId: string
  date: string | null
  time: string | null
  lines: ParsedLine[]
  /** Totale stampato (TOTALT / SUM / Å BETALE). */
  printedTotal: number | null
  /** Somma di tutte le righe (articoli + sconti + pant). */
  computedTotal: number
  /** Spesa vera: articoli al netto degli sconti, pant escluso. */
  spend: number
  /** Deposito vuoti pagato (non è spesa). */
  pantPaid: number
  /** Buono vuoti usato (negativo, non è spesa). */
  pantReturned: number
  totalMatches: boolean
  mismatchAccepted?: boolean
  /** 0..1: sotto QUALITY_THRESHOLD si propone Gemini. */
  quality: number
  warnings: string[]
  source?: 'tesseract' | 'gemini' | 'manual' | 'digital'
}

export interface OcrLine {
  text: string
  /** 0..100 */
  confidence?: number
}

const STOP = [/^\s*(sum|totalt?|total\s?sum|å\s?betale|a\s?betale|til\s?gode|betalt)\b/i]
const isStop = (t: string) => STOP.some((re) => re.test(t) || re.test(t.replace(/0/g, 'o')))
const NOISE = [
  /org\.?\s?n(?:r|o)\b/i, /\bforetaks/i, /\bmva\b/i, /\bkvittering\b/i, /\bkasse\b/i, /\bkasserer\b/i,
  /\btlf\.?\b/i, /\btelefon\b/i, /\bwww\.|\.no\b/i, /\bbankaxept\b/i, /\bvisa\b/i, /\bmastercard\b/i,
  /\bvipps\b/i, /\bkontant\b/i, /\bveksel\b/i, /\bkort\b/i, /\bterminal\b/i, /\bref\.?\s?nr/i,
  /\bbax\b/i, /\baid\b/i, /\btvr\b/i, /\bgodkjent\b/i, /\bvelkommen\b/i,
  /\btakk\s?for/i, /\bbutikk\s?nr/i, /\bbong\b/i, /\bantall\s?varer\b/i, /\bgrunnlag\b/i,
]
// "Pant" = deposito pagato; "pantelapp/panteautomat/pant retur" = buono vuoti usato.
const PANT_RETURN = /\bpant(e|\s)?(lapp|bong|automat|retur|kvittering)|\btomgods\b|\bpanteboks\b/i
const PANT = /\bpant\b|\bpant\s?[abc]\b|\bpantesats\b|\bemballasje\b/i
// "2 x 12,90", "2 stk x 12,90 25,80", "3 à 10,00"
const QTY = /^\s*(\d{1,3})\s*(?:stk|st|pk)?\.?\s*[x×*à@]\s*(\d+\s?[,.]\s?\d{2})\b/i
// "0,842 kg x 24,90 kr/kg 20,97"
const WEIGHT = /^\s*(\d+[,.]\d{1,3})\s*kg\s*[x×*à@]?\s*(?:kr\.?\s*)?(\d+\s?[,.]\s?\d{2})\s*(?:kr)?\s*(?:\/\s*kg)?/i
const DATE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/
const TIME = /\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?\b/
const letters = (s: string) => (s.match(/[a-zæøå]/gi) ?? []).length

/** Pulisce una riga OCR: spazi, virgolette, spazzatura iniziale (tiene il meno). */
export function cleanLine(s: string): string {
  return String(s)
    .replace(/[–—]/g, '-')
    .replace(/[“”"'`´]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,:;_~*#=-]+(?=\S)/, (m) => (m.trim() === '-' ? '-' : ''))
    .trim()
}

function parseDateTime(lines: string[]): { date: string | null; time: string | null } {
  for (const l of lines) {
    const m = l.match(DATE)
    if (!m) continue
    const d = Number(m[1])
    const mo = Number(m[2])
    let y = Number(m[3])
    if (y < 100) y += 2000
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000 || y > 2100) continue
    const t = l.replace(m[0], ' ').match(TIME)
    return {
      date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      time: t ? `${t[1].padStart(2, '0')}:${t[2]}` : null,
    }
  }
  return { date: null, time: null }
}

function findPrintedTotal(lines: string[]): number | null {
  // L'ultima riga forte con importo: "Å BETALE" dopo "SUM 5 VARER" vince.
  let total: number | null = null
  for (const l of lines) {
    if (!isStop(l) || /\bmva\b/i.test(l)) continue
    const s = splitTrailingMoney(l)
    if (s && s.amount > 0) total = s.amount
  }
  return total
}

function stripName(name: string, chain: ChainRule): string {
  let n = name
  for (const re of chain.stripName) n = n.replace(re, '')
  return n
    .replace(/(?<=[A-ZÆØÅ])0(?=[A-ZÆØÅ])|(?<=\s)0(?=[A-ZÆØÅ]{2})/g, 'O') // OCR: "C0LA" → "COLA"
    .replace(/\s+\d{1,2}\s?%$/, '') // colonna IVA "15%"
    .replace(/\s+[A-C]$/, '') // lettera IVA
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function line(id: string, kind: LineKind, name: string, amount: number, raw: string[], conf: number, extra: Partial<ParsedLine> = {}): ParsedLine {
  const flags = [...(extra.flags ?? [])]
  if (conf < 0.6) flags.push('low_ocr_confidence')
  if (kind === 'item') {
    if (/[^\wæøåÆØÅ\s%.,/&+()-]/.test(name)) flags.push('odd_characters')
    if (letters(name) < 3) flags.push('short_name')
    if (amount > 2000) flags.push('unusually_high')
  }
  let c = conf
  for (const f of flags) c -= f === 'qty_price_mismatch' ? 0.3 : 0.1
  return {
    id, kind, name, amount: round2(amount), qty: null, unit: null, unitPrice: null, discount: 0, attachedTo: null, raw,
    ...extra, flags, confidence: Math.max(0, Math.min(1, round2(c))),
  }
}

/**
 * Legge il testo OCR.
 * @param input testo grezzo, oppure righe OCR con confidenza 0..100 (Tesseract)
 * @param opts.chainId forza la catena (scelta dall'utente)
 */
export function parseReceipt(input: string | OcrLine[], opts: { chainId?: string } = {}): ParsedReceipt {
  const ocrLines: OcrLine[] = typeof input === 'string' ? input.split(/\r?\n/).map((text) => ({ text })) : input
  const fullText = ocrLines.map((l) => l.text).join('\n')
  const chainId = opts.chainId ?? detectChain(fullText)
  const chain = chainRule(chainId)
  const discountRes = discountPatterns(chain)

  const lines = ocrLines.map((l) => ({ text: cleanLine(l.text), conf: (l.confidence ?? 100) / 100 })).filter((l) => l.text)
  const texts = lines.map((l) => l.text)
  const { date, time } = parseDateTime(texts)
  const printedTotal = findPrintedTotal(texts)

  const out: ParsedLine[] = []
  const warnings: string[] = []
  let pendingName: { text: string; conf: number } | null = null // nome senza prezzo: il prezzo è sulla riga dopo
  let pendingQty: { qty: number; unit: 'stk' | 'kg'; unitPrice: number; raw: string } | null = null // qtà prima del nome
  let started = false
  let n = 0
  const newId = () => `l${++n}`
  const lastItem = () => [...out].reverse().find((l) => l.kind === 'item')
  const dropPendingName = () => {
    if (pendingName) warnings.push(`Riga senza prezzo ignorata: "${pendingName.text}"`)
    pendingName = null
  }

  // Riga di quantità o peso: si attacca al nome in sospeso, all'articolo prima, o al prossimo.
  const qtyLine = (text: string, conf: number, qty: number, unit: 'stk' | 'kg', unitPrice: number, rest: string) => {
    const tail = splitTrailingMoney(rest)
    const expected = round2(qty * unitPrice)
    const amount = tail ? tail.amount : expected
    const flags = tail ? [] : ['amount_computed']
    if (tail && Math.abs(expected - amount) > 0.05) flags.push('qty_price_mismatch')
    if (pendingName) {
      out.push(line(newId(), 'item', pendingName.text, amount, [pendingName.text, text], Math.min(conf, pendingName.conf), { qty, unit, unitPrice, flags }))
      pendingName = null
      return
    }
    const prev = lastItem()
    if (prev && prev.qty == null && Math.abs(prev.amount - expected) <= 0.05) {
      Object.assign(prev, { qty, unit, unitPrice })
      prev.raw.push(text)
    } else {
      pendingQty = { qty, unit, unitPrice, raw: text }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const { text, conf } = lines[i]
    if (isStop(text)) {
      if (started) break
      continue
    }
    if (chain.ignore.some((re) => re.test(text))) continue
    if (NOISE.some((re) => re.test(text)) && !PANT.test(text)) continue
    if (DATE.test(text) && !splitTrailingMoney(text.replace(DATE, ''))) continue

    const w = text.match(WEIGHT)
    if (w && w.index !== undefined) {
      qtyLine(text, conf, parseDecimal(w[1])!, 'kg', parseMoney(w[2])!, text.slice(w.index + w[0].length))
      started = true
      continue
    }
    const q = text.match(QTY)
    if (q && q.index === 0) {
      qtyLine(text, conf, Number(q[1]), 'stk', parseMoney(q[2])!, text.slice(q[0].length))
      started = true
      continue
    }

    const split = splitTrailingMoney(text)
    if (!split) {
      // Nome senza prezzo: articolo col prezzo sulla riga dopo, oppure intestazione/spazzatura.
      if (letters(text) >= 3) {
        const next = lines[i + 1]?.text ?? ''
        if (started || QTY.test(next) || WEIGHT.test(next)) {
          dropPendingName()
          pendingName = { text: stripName(text, chain), conf }
        }
      }
      continue
    }

    const name = stripName(split.text, chain)
    const amount = split.amount
    if (!name && pendingName == null) continue // numero da solo: subtotale di colonna
    started = true
    const raw = [text]

    if (PANT_RETURN.test(name) || (PANT.test(name) && amount < 0)) {
      out.push(line(newId(), 'pant_return', name, -Math.abs(amount), raw, conf))
      continue
    }
    if (PANT.test(name)) {
      out.push(line(newId(), 'pant', name, amount, raw, conf, { attachedTo: lastItem()?.id ?? null }))
      continue
    }
    if (amount < 0 || discountRes.some((re) => re.test(name))) {
      const prev = lastItem()
      const d = line(newId(), 'discount', name, -Math.abs(amount), raw, conf, prev ? { attachedTo: prev.id } : { flags: ['discount_without_item'] })
      if (prev) prev.discount = round2(prev.discount + d.amount)
      out.push(d)
      continue
    }

    let itemName = name
    if (pendingName && letters(name) < 3) {
      itemName = (pendingName as { text: string }).text
      raw.unshift(itemName)
      pendingName = null
    } else dropPendingName()

    const it = line(newId(), 'item', itemName, amount, raw, conf)
    const pq = pendingQty as { qty: number; unit: 'stk' | 'kg'; unitPrice: number; raw: string } | null
    if (pq && Math.abs(round2(pq.qty * pq.unitPrice) - amount) <= 0.05) {
      Object.assign(it, { qty: pq.qty, unit: pq.unit, unitPrice: pq.unitPrice })
      it.raw.unshift(pq.raw)
    }
    pendingQty = null
    out.push(it)
  }
  dropPendingName()

  return summarize({ chainId, date, time, lines: out, printedTotal, warnings, source: 'tesseract' })
}

/** Ricalcola totali, confronto col totale stampato e qualità. La schermata di correzione lo richiama a ogni modifica. */
export function summarize(r: Pick<ParsedReceipt, 'chainId' | 'date' | 'time' | 'lines' | 'printedTotal'> & Partial<ParsedReceipt>): ParsedReceipt {
  const sum = (kind: LineKind) => round2(r.lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.amount, 0))
  const items = sum('item')
  const discounts = sum('discount')
  const pantPaid = sum('pant')
  const pantReturned = sum('pant_return')
  const computedTotal = round2(items + discounts + pantPaid + pantReturned)
  const totalMatches = r.printedTotal != null && Math.abs(computedTotal - r.printedTotal) <= 0.05

  const warnings = [...(r.warnings ?? [])]
  if (r.printedTotal == null) warnings.push('Totale non trovato sullo scontrino')
  else if (!totalMatches) warnings.push(`La somma delle righe (${computedTotal.toFixed(2)}) non corrisponde al totale (${r.printedTotal.toFixed(2)})`)
  const itemLines = r.lines.filter((l) => l.kind === 'item')
  if (!itemLines.length) warnings.push('Nessun articolo riconosciuto')

  const avgConf = itemLines.length ? itemLines.reduce((s, l) => s + l.confidence, 0) / itemLines.length : 0
  const quality = itemLines.length ? 0.5 * avgConf + (totalMatches ? 0.4 : 0) + (r.date ? 0.1 : 0) : 0

  return {
    ...r,
    computedTotal,
    spend: round2(items + discounts),
    pantPaid,
    pantReturned,
    totalMatches,
    mismatchAccepted: totalMatches ? false : Boolean(r.mismatchAccepted),
    quality: round2(quality),
    warnings,
  }
}
