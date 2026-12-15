// Numeri degli scontrini norvegesi: "12,90", "1 299,00", "12,90-", "-5,00", e lettere lette male dall'OCR.

const OCR_DIGIT_FIX: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', '|': '1', S: '5', s: '5', B: '8', Z: '2', z: '2' }

/** Importo in fondo alla riga: meno facoltativo, cifre (anche con spazio delle migliaia), 2 decimali, meno finale facoltativo. */
const MONEY_AT_END = /(-\s?)?((?:\d{1,3}(?:[ .]\d{3})+|\d+)\s?[,.]\s?\d{2})(\s?-)?\s*(?:kr|nok)?\s*$/i

export const round2 = (n: number) => Math.round(n * 100) / 100

/** "1 299,00" / "12.90" / "12,9O" → numero in corone; null se non è un prezzo. */
export function parseMoney(token: string | null | undefined): number | null {
  if (token == null) return null
  let s = String(token).trim()
  const negative = /^-/.test(s) || /-$/.test(s)
  s = s.replace(/^-|-$/g, '').replace(/kr|nok/gi, '').trim()
  s = s.replace(/[OoDQIl|SsBZz]/g, (c) => OCR_DIGIT_FIX[c] ?? c)
  const m = s.match(/^(\d{1,3}(?:[ .]\d{3})+|\d+)\s?[,.]\s?(\d{2})$/)
  if (!m) return null
  const value = Number(`${m[1].replace(/[ .]/g, '')}.${m[2]}`)
  if (!Number.isFinite(value)) return null
  return negative ? -value : value
}

/** Decimale con 0-3 decimali ("0,842", "1,5", "3"). */
export function parseDecimal(token: string | null | undefined): number | null {
  if (token == null) return null
  const s = String(token).trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null
}

/** Separa testo e importo finale, se la riga finisce con un prezzo. */
export function splitTrailingMoney(line: string): { text: string; amount: number } | null {
  const fixed = line.replace(/([\dOoIlSB]{1,6}\s?[,.]\s?[\dOoIlSB]{2}-?)\s*(?:kr)?\s*$/, (tok) =>
    tok.replace(/[OoIlSB]/g, (c) => OCR_DIGIT_FIX[c] ?? c),
  )
  const m = fixed.match(MONEY_AT_END)
  if (!m || m.index === undefined) return null
  const value = parseMoney(m[2])
  if (value == null) return null
  return { text: fixed.slice(0, m.index).trim(), amount: m[1] || m[3] ? -value : value }
}
