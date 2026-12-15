// Scontrini digitali: PDF o testo condiviso dalle app (Trumf, Coop, Rema/Æ) o estratto da Comandi Rapidi su iPhone.
// Il testo è già giusto: lo stesso parser per catena della foto, ma senza errori di lettura da segnalare.

import { parseReceipt, type ParsedReceipt } from './parse'

export type ImportKind = 'pdf' | 'image' | 'text' | 'unknown'

/** Che cosa è arrivato: dal tipo MIME, se manca dall'estensione (alcune app condividono come octet-stream). */
export function receiptKindOf(file: { type?: string; name?: string }): ImportKind {
  const type = (file.type ?? '').toLowerCase()
  const name = (file.name ?? '').toLowerCase()
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|heic|heif)$/.test(name)) return 'image'
  if (type.startsWith('text/') || /\.(txt|text)$/.test(name)) return 'text'
  return 'unknown'
}

/** Righe di uno scontrino digitale → scontrino strutturato. Testo vuoto o senza articoli → errore spiegato. */
export function parseDigital(input: string | string[], opts: { chainId?: string } = {}): ParsedReceipt {
  const lines = (typeof input === 'string' ? input.split(/\r?\n/) : input)
    // gli a capo dentro le celle dei PDF e le tabulazioni delle app diventano spazi larghi
    .flatMap((l) => l.split(/\r/)).map((l) => l.replace(/\t+/g, '  ').replace(/ /g, ' '))
  const parsed = parseReceipt(lines.map((text) => ({ text, confidence: 100 })), opts)
  return { ...parsed, source: 'digital', quality: Math.max(parsed.quality, parsed.lines.length ? 0.9 : 0) }
}
