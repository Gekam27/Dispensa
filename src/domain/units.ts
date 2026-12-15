import type { Unit } from '../data/types'

/** Legge un formato dal testo: "400G" → 0.4 kg, "1,5L" → 1.5 l, "6X0,33L" → 1.98 l. */
export function parseSize(text: string): { size: number; unit: Exclude<Unit, 'pz'> } | null {
  const m = text.toUpperCase().match(/(?:(\d+)\s*X\s*)?(\d+(?:[.,]\d+)?)\s*(KG|G|GR|L|DL|CL|ML)\b/)
  if (!m) return null
  const count = m[1] ? Number(m[1]) : 1
  const n = Number(m[2].replace(',', '.')) * count
  const factor: Record<string, [number, 'kg' | 'l']> = {
    KG: [1, 'kg'], G: [0.001, 'kg'], GR: [0.001, 'kg'],
    L: [1, 'l'], DL: [0.1, 'l'], CL: [0.01, 'l'], ML: [0.001, 'l'],
  }
  const [f, unit] = factor[m[3]]
  return { size: Math.round(n * f * 1000) / 1000, unit }
}

/**
 * Prezzo confrontabile (NOK per kg / l / pz).
 * quantity = pezzi (o kg/l se venduto a peso con unitSize null); unitSize = contenuto di un pezzo.
 */
export function pricePerUnit(total: number, quantity: number, unitSize: number | null): number | null {
  const amount = quantity * (unitSize ?? 1)
  if (!(amount > 0)) return null
  return Math.round((total / amount) * 100) / 100
}
