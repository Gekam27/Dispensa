// Riserva facoltativa quando l'OCR locale legge male: Gemini API, piano gratuito, con la chiave di Mario.
// Verificato il 15/12/2026: il piano gratuito esiste; gemini-3.1-flash-lite è gratis (circa 15 richieste/min,
// 500/giorno, letture non ufficiali: i limiti veri sono in AI Studio). Sul piano gratuito Google può usare le
// immagini per migliorare i suoi prodotti: per questo si usa solo se l'utente lo attiva.

import { detectChain } from './chains'
import { round2 } from './numbers'
import { summarize, type LineKind, type ParsedLine, type ParsedReceipt } from './parse'

export const GEMINI_MODEL = 'gemini-3.1-flash-lite'
const ENDPOINT = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`

const PROMPT = `You read a Norwegian grocery receipt photo. Return JSON only.
- chain: store chain name as printed (e.g. "REMA 1000", "KIWI", "Coop Extra", "MENY", "Bunnpris").
- date: YYYY-MM-DD, time: HH:MM if printed.
- lines: every purchase line in order. kind is "item", "discount" (rabatt, negative), "pant" (bottle deposit, positive)
  or "pant_return" (pantelapp, negative). amount is the line total in NOK as printed (dot as decimal separator).
  For weighed goods give qty in kg and unitPrice per kg; for "2 x 12,90" give qty 2 and unitPrice 12.90.
- total: the amount paid (TOTALT / Å BETALE / SUM).
Do not invent lines. Copy names exactly as printed.`

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    chain: { type: 'STRING' },
    date: { type: 'STRING', nullable: true },
    time: { type: 'STRING', nullable: true },
    total: { type: 'NUMBER', nullable: true },
    lines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          kind: { type: 'STRING', enum: ['item', 'discount', 'pant', 'pant_return'] },
          amount: { type: 'NUMBER' },
          qty: { type: 'NUMBER', nullable: true },
          unit: { type: 'STRING', enum: ['stk', 'kg'], nullable: true },
          unitPrice: { type: 'NUMBER', nullable: true },
        },
        required: ['name', 'kind', 'amount'],
      },
    },
  },
  required: ['chain', 'lines'],
}

export interface GeminiReceipt {
  chain?: string
  date?: string | null
  time?: string | null
  total?: number | null
  lines?: { name?: string; kind?: string; amount?: number; qty?: number | null; unit?: string | null; unitPrice?: number | null }[]
}

export class GeminiError extends Error {
  code: 'no_key' | 'rate_limited' | 'http' | 'bad_json'
  constructor(code: GeminiError['code'], message: string) {
    super(message)
    this.code = code
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Legge lo scontrino con Gemini; stessa forma di parseReceipt(). */
export async function readWithGemini(photo: Blob, opts: { apiKey: string; model?: string; fetch?: typeof fetch; signal?: AbortSignal }): Promise<ParsedReceipt> {
  if (!opts.apiKey) throw new GeminiError('no_key', 'Manca la chiave API di Gemini (Impostazioni)')
  const f = opts.fetch ?? fetch
  const res = await f(ENDPOINT(opts.model ?? GEMINI_MODEL), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: photo.type || 'image/jpeg', data: await toBase64(photo) } }, { text: PROMPT }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0 },
    }),
    signal: opts.signal,
  })
  if (res.status === 429) throw new GeminiError('rate_limited', 'Limite gratuito di Gemini raggiunto, riprova più tardi')
  if (!res.ok) throw new GeminiError('http', `Gemini: errore ${res.status}`)
  const json = await res.json()
  const text: string = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  try {
    return fromGemini(JSON.parse(text))
  } catch {
    throw new GeminiError('bad_json', 'Gemini ha risposto in un formato non valido')
  }
}

const KINDS: LineKind[] = ['item', 'discount', 'pant', 'pant_return']

/** JSON di Gemini → ParsedReceipt. */
export function fromGemini(data: GeminiReceipt): ParsedReceipt {
  const lines: ParsedLine[] = []
  let lastItem: ParsedLine | null = null
  for (const [i, g] of (data.lines ?? []).entries()) {
    const kind = KINDS.includes(g.kind as LineKind) ? (g.kind as LineKind) : 'item'
    const a = Math.abs(round2(Number(g.amount) || 0))
    const line: ParsedLine = {
      id: `l${i + 1}`, kind, name: String(g.name ?? '').trim(), amount: kind === 'discount' || kind === 'pant_return' ? -a : a,
      qty: g.qty ?? null, unit: g.unit === 'kg' || g.unit === 'stk' ? g.unit : null, unitPrice: g.unitPrice ?? null,
      discount: 0, attachedTo: null, raw: [], confidence: 0.85, flags: ['ai_read'],
    }
    if ((kind === 'discount' || kind === 'pant') && lastItem) {
      line.attachedTo = lastItem.id
      if (kind === 'discount') lastItem.discount = round2(lastItem.discount + line.amount)
    }
    if (kind === 'item') lastItem = line
    lines.push(line)
  }
  return summarize({
    chainId: detectChain(String(data.chain ?? '')),
    date: /^\d{4}-\d{2}-\d{2}$/.test(data.date ?? '') ? data.date! : null,
    time: /^\d{2}:\d{2}$/.test(data.time ?? '') ? data.time! : null,
    lines,
    printedTotal: data.total ?? null,
    source: 'gemini',
  })
}
