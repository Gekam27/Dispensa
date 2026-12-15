// Import di scontrini da file: l'export GDPR di Trumf, Coop o Æ, oppure un CSV/JSON qualsiasi
// con una riga per articolo. Il formato di questi export non è pubblico e può cambiare, quindi
// il lettore è tollerante: riconosce le colonne dal nome (norvegese o inglese) e raggruppa le
// righe in scontrini per numero di scontrino, oppure per giorno + negozio.

import { detectChain, UNKNOWN_CHAIN } from './engine/chains'
import { summarize, type ParsedLine, type ParsedReceipt } from './engine/parse'

export interface ImportRow {
  receiptKey: string | null
  date: string // AAAA-MM-GG
  time: string | null // HH:MM
  store: string
  product: string
  amount: number
  qty: number | null
}

export interface ImportReceipt {
  key: string
  store: string
  chainId: string
  date: string
  time: string | null
  lines: { name: string; amount: number; qty: number | null }[]
  total: number
}

const FIELDS: Record<keyof Omit<ImportRow, 'time'>, string[]> = {
  receiptKey: ['kvitteringsnummer', 'kvitteringsnr', 'kvittering', 'kvitteringid', 'receipt', 'receiptid', 'receiptnumber', 'transaksjon', 'transaksjonsid', 'transactionid', 'transaction', 'bong', 'bongnr', 'ordreid', 'orderid'],
  date: ['dato', 'kjøpsdato', 'kjopsdato', 'handledato', 'transaksjonsdato', 'tidspunkt', 'tid', 'date', 'purchasedate', 'purchasedat', 'timestamp', 'datetime', 'time'],
  store: ['butikk', 'butikknavn', 'kjede', 'forhandler', 'store', 'storename', 'shop', 'merchant', 'chain', 'sted'],
  product: ['vare', 'varenavn', 'produkt', 'produktnavn', 'beskrivelse', 'artikkel', 'artikkelnavn', 'product', 'productname', 'name', 'description', 'item', 'itemname', 'tekst'],
  amount: ['beløp', 'belop', 'linjesum', 'linjebeløp', 'sum', 'totalpris', 'pris', 'total', 'amount', 'linetotal', 'price', 'totalprice', 'kr'],
  qty: ['antall', 'mengde', 'kvantum', 'quantity', 'qty', 'count'],
}
const LINE_ARRAYS = ['varelinjer', 'linjer', 'varer', 'produkter', 'lines', 'items', 'products', 'articles']

const norm = (k: string) => k.toLowerCase().normalize('NFC').replace(/[\s_\-.]/g, '')

function pick(obj: Record<string, unknown>, field: keyof typeof FIELDS): unknown {
  const keys = Object.keys(obj)
  for (const want of FIELDS[field]) {
    const k = keys.find((x) => norm(x) === want)
    if (k && obj[k] != null && obj[k] !== '') return obj[k]
  }
  return undefined
}

/** "1 234,50", "kr 23.50", "-12,90" → numero. */
export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  let s = v.replace(/kr|nok/gi, '').replace(/[\s ]/g, '')
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/,/g, '')
  const n = Number(s)
  return s && Number.isFinite(n) ? n : null
}

/** "2026-12-01", "01.12.2026", "1/12/26 18:05", ISO con ora → data locale e ora. */
export function parseDate(v: unknown): { date: string; time: string | null } | null {
  if (typeof v === 'number') v = new Date(v > 1e12 ? v : v * 1000).toISOString()
  if (typeof v !== 'string') return null
  const s = v.trim()
  const pad = (n: string | number) => String(n).padStart(2, '0')
  const time = (rest: string) => { const m = rest.match(/(\d{1,2})[:.](\d{2})/); return m ? `${pad(m[1])}:${m[2]}` : null }
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](.*))?$/)
  if (m) {
    if (m[4] && /[zZ]|[+-]\d{2}:?\d{2}$/.test(m[4])) {
      // con fuso: data e ora in ora locale
      const d = new Date(s)
      if (!isNaN(d.getTime())) return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
    }
    return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? time(m[4]) : null }
  }
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})(.*)$/)
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3]
    return { date: `${y}-${pad(m[2])}-${pad(m[1])}`, time: time(m[4]) }
  }
  return null
}

/** CSV con separatore ; , o tab (scelto dall'intestazione), campi tra virgolette. */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()))
  if (!head) return []
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])))
}

/** Trova nel JSON la lista di scontrini o di righe (anche annidata, es. { kvitteringer: [...] }). */
function jsonRecords(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
  if (data && typeof data === 'object') {
    for (const v of Object.values(data)) {
      const r = jsonRecords(v)
      if (r.length) return r
    }
  }
  return []
}

function lineArray(o: Record<string, unknown>): Record<string, unknown>[] | null {
  for (const [k, v] of Object.entries(o)) {
    if (LINE_ARRAYS.includes(norm(k)) && Array.isArray(v) && v.some((x) => x && typeof x === 'object')) return v as Record<string, unknown>[]
  }
  return null
}

/** Dal testo del file alle righe articolo. Le righe senza data, nome o importo si scartano (contate in skipped). */
export function readImportFile(text: string, fileName = ''): { rows: ImportRow[]; skipped: number } {
  const trimmed = text.trim()
  const isJson = /\.json$/i.test(fileName) || trimmed.startsWith('{') || trimmed.startsWith('[')
  const flat: Record<string, unknown>[] = []
  if (isJson) {
    let data: unknown
    try { data = JSON.parse(trimmed) } catch { throw new Error('Il file JSON non si legge.') }
    for (const rec of jsonRecords(data)) {
      const lines = lineArray(rec)
      if (!lines) { flat.push(rec); continue }
      const parent: Record<string, unknown> = { ...rec }
      if (pick(rec, 'receiptKey') == null) parent.__key = `${pick(rec, 'date')}|${pick(rec, 'store')}|${flat.length}`
      for (const l of lines) flat.push({ ...parent, ...l, __parent: true })
    }
  } else {
    flat.push(...parseCsv(text))
  }
  if (!flat.length) throw new Error('Nel file non ho trovato righe.')
  const rows: ImportRow[] = []
  let skipped = 0
  for (const o of flat) {
    const when = parseDate(pick(o, 'date'))
    const product = String(pick(o, 'product') ?? '').trim()
    const amount = parseAmount(pick(o, 'amount'))
    if (!when || !product || amount === null) { skipped++; continue }
    const key = pick(o, 'receiptKey') ?? o.__key
    const q = parseAmount(pick(o, 'qty'))
    rows.push({ receiptKey: key != null ? String(key) : null, date: when.date, time: when.time, store: String(pick(o, 'store') ?? '').trim(), product, amount, qty: q })
  }
  if (!rows.length) {
    throw new Error('Non riconosco le colonne. Servono almeno data, prodotto e importo (es. dato, vare, beløp).')
  }
  return { rows, skipped }
}

/** Righe → scontrini, con la catena dedotta dal nome del negozio. */
export function groupReceipts(rows: ImportRow[]): ImportReceipt[] {
  const by = new Map<string, ImportReceipt>()
  for (const r of rows) {
    const key = r.receiptKey ?? `${r.date}|${r.store.toLowerCase()}`
    let rec = by.get(key)
    if (!rec) {
      rec = { key, store: r.store, chainId: detectChain(r.store), date: r.date, time: r.time, lines: [], total: 0 }
      by.set(key, rec)
    }
    rec.lines.push({ name: r.product, amount: r.amount, qty: r.qty })
    rec.total = Math.round((rec.total + r.amount) * 100) / 100
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Uno scontrino importato nel formato della schermata di correzione, così si riusano abbinamenti e salvataggio. */
export function toParsed(r: ImportReceipt, chainId = r.chainId): ParsedReceipt {
  const lines: ParsedLine[] = r.lines.map((l, i) => ({
    id: `imp${i}`,
    kind: /\bpant\b/i.test(l.name) ? (l.amount < 0 ? 'pant_return' : 'pant') : l.amount < 0 ? 'discount' : 'item',
    name: l.name,
    amount: l.amount,
    qty: l.qty,
    unit: l.qty != null && !Number.isInteger(l.qty) ? 'kg' : l.qty != null ? 'stk' : null,
    unitPrice: null,
    discount: 0,
    attachedTo: null,
    raw: [l.name],
    confidence: 1,
    flags: [],
  }))
  return { ...summarize({ chainId, date: r.date, time: r.time, lines, printedTotal: r.total }), source: 'manual' }
}

export const KNOWN = (chainId: string) => chainId !== UNKNOWN_CHAIN
