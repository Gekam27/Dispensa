// Validazione dei pagamenti in arrivo dal Comando Rapido: gemello TS di public.ingest_payment
// (supabase/migrations/0009_soldi.sql), usato dalla modalità demo e dai test. Il database resta l'unica difesa vera.
import type { IngestBody } from '../../data/types'
import { MAX_AMOUNT, parseAmount } from './amount'

export const TOKEN_RE = /^dsp_[0-9a-f]{64}$/
export const RATE_PER_HOUR = 30
export const RATE_PER_DAY = 150
export const MAX_KEYS = 3

/** Via caratteri di controllo e invisibili di direzione, spazi compattati, tagliato a max. */
export function cleanText(s: string | null | undefined, max: number): string {
  // eslint-disable-next-line no-control-regex
  return (s ?? '').replace(/[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Etichetta della carta senza sequenze lunghe di cifre (6 o più, anche con spazi o trattini). */
export const cleanCard = (s: string | null | undefined) =>
  cleanText(cleanText(s, 100).replace(/[0-9](?:[ -]?[0-9]){5,}/g, ''), 40) || null

export interface CleanPayment {
  amountRaw: string | null
  amountNok: number | null
  merchant: string
  card: string | null
  at: Date
}

/** null = rifiutato (stesso esito per ogni motivo, come nel database). */
export function cleanIngest(b: IngestBody, now = new Date()): CleanPayment | null {
  const len = (s: string | null | undefined) => (s ?? '').length
  if (typeof b.chiave !== 'string' || b.chiave.length !== 68 || !TOKEN_RE.test(b.chiave)
    || len(b.importo) > 40 || len(b.esercente) > 200 || len(b.carta) > 100 || len(b.quando) > 40) return null
  const amountRaw = cleanText(b.importo, 40) || null
  const amountNok = parseAmount(amountRaw).nok
  if (amountNok != null && Math.abs(amountNok) > MAX_AMOUNT) return null
  let at = b.quando ? new Date(b.quando) : now
  const t = at.getTime()
  if (Number.isNaN(t) || t > now.getTime() + 86_400_000 || t < now.getTime() - 30 * 86_400_000) at = now
  return { amountRaw, amountNok, merchant: cleanText(b.esercente, 80) || 'Senza nome', card: cleanCard(b.carta), at }
}

/** Minuto UTC "YYYY-MM-DDTHH:MI", come nella chiave anti-doppione del database. */
export const minuteKey = (d: Date) => d.toISOString().slice(0, 16)
