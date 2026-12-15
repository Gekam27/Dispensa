// "Vero sconto?": dallo storico prezzi di un prodotto in una catena capisce se il prezzo
// di oggi è uno sconto vero, un finto sconto (prezzo alzato poco prima e poi "scontato"
// al livello di sempre), un rincaro, o il minimo degli ultimi 90 giorni (fai scorta).

import { round2 } from '../money.ts'

export interface PricePoint {
  day: string // YYYY-MM-DD
  price: number
}

export type DealVerdict = 'finto' | 'vero' | 'minimo' | 'rincaro' | 'normale'

export interface DealAnalysis {
  verdict: DealVerdict
  current: number
  /** Da quando vale il prezzo di oggi. */
  since: string
  /** Prezzo "normale": il più frequente prima del prezzo di oggi (e prima dell'eventuale rialzo). */
  usual: number
  /** Variazione del prezzo di oggi rispetto al normale, in % (negativo = più basso). */
  pctVsUsual: number
  /** Prezzo prima del calo di oggi (quello che il cartellino mostra come "prima"). */
  previous: number | null
  /** Nel finto sconto: il prezzo gonfiato e quando è partito. */
  hike: { price: number; from: string } | null
  lowest: number
  highest: number
  /** Giorni di storico usati. */
  days: number
}

export interface DealOptions {
  /** Calo minimo rispetto al normale per parlare di sconto vero (0.10 = 10%). */
  minDiscount?: number
  /** Rialzo minimo per considerare "gonfiato" il prezzo prima dello sconto. */
  minHike?: number
  /** Quanto indietro guardare per un rialzo prima dello sconto. */
  hikeWindowDays?: number
  /** Storico minimo per dare un giudizio. */
  minDays?: number
}

interface Run {
  price: number
  from: string
  to: string
  days: number
}

const DAY = 86_400_000
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)

/** Raggruppa i giorni consecutivi con lo stesso prezzo; i buchi ereditano il prezzo precedente. */
export function priceRuns(points: PricePoint[]): Run[] {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day))
  const runs: Run[] = []
  for (const p of sorted) {
    const price = round2(p.price)
    const last = runs.at(-1)
    if (last && Math.abs(last.price - price) < 0.005) {
      last.days += Math.max(1, daysBetween(last.to, p.day))
      last.to = p.day
    } else {
      if (last) last.days += Math.max(0, daysBetween(last.to, p.day) - 1)
      runs.push({ price, from: p.day, to: p.day, days: 1 })
    }
  }
  return runs
}

/** Il prezzo tenuto per più giorni: il "prezzo di sempre". */
function usualPrice(runs: Run[]): number | null {
  const byPrice = new Map<number, number>()
  for (const r of runs) byPrice.set(r.price, (byPrice.get(r.price) ?? 0) + r.days)
  let best: number | null = null
  let bestDays = 0
  for (const [price, d] of byPrice) {
    if (d > bestDays || (d === bestDays && best !== null && price < best)) [best, bestDays] = [price, d]
  }
  return best
}

export function analyzeDeal(points: PricePoint[], opts: DealOptions = {}): DealAnalysis | null {
  const minDiscount = opts.minDiscount ?? 0.1
  const minHike = opts.minHike ?? 0.1
  const hikeWindow = opts.hikeWindowDays ?? 42
  const minDays = opts.minDays ?? 14

  const runs = priceRuns(points.filter((p) => p.price > 0))
  if (runs.length === 0) return null
  const first = runs[0].from
  const cur = runs.at(-1)!
  const span = daysBetween(first, cur.to) + 1
  if (span < minDays) return null

  const before = runs.slice(0, -1)
  const all = runs.map((r) => r.price)
  const base = {
    current: cur.price,
    since: cur.from,
    lowest: Math.min(...all),
    highest: Math.max(...all),
    days: span,
  }
  if (before.length === 0) {
    return { ...base, verdict: 'normale', usual: cur.price, pctVsUsual: 0, previous: null, hike: null }
  }

  const previous = before.at(-1)!.price
  // Rialzo prima del calo: i prezzi nelle settimane subito prima di oggi che stanno sopra
  // il prezzo di sempre di quel periodo.
  const recent = before.filter((r) => daysBetween(r.from, cur.from) <= hikeWindow)
  const older = before.filter((r) => daysBetween(r.from, cur.from) > hikeWindow)
  const usualOlder = usualPrice(older)
  const usualAll = usualPrice(before)!

  const pct = (a: number, b: number) => round2(((a - b) / b) * 100)
  const dropped = cur.price < previous

  if (dropped && usualOlder !== null) {
    const hikeRun = recent.filter((r) => r.price >= usualOlder * (1 + minHike)).sort((a, b) => b.price - a.price)[0]
    if (hikeRun && cur.price >= usualOlder * (1 - minDiscount / 2)) {
      return {
        ...base, verdict: 'finto', usual: usualOlder, pctVsUsual: pct(cur.price, usualOlder), previous,
        hike: { price: hikeRun.price, from: hikeRun.from },
      }
    }
  }

  const usual = usualOlder !== null && recent.every((r) => r.price >= usualOlder) ? usualOlder : usualAll
  const vsUsual = pct(cur.price, usual)
  const isLowest = cur.price <= base.lowest && cur.price < usual
  let verdict: DealVerdict = 'normale'
  if (cur.price <= usual * (1 - minDiscount)) verdict = isLowest ? 'minimo' : 'vero'
  else if (isLowest && cur.price < usual * 0.97) verdict = 'minimo'
  else if (cur.price >= usual * (1 + minHike)) verdict = 'rincaro'
  return { ...base, verdict, usual, pctVsUsual: vsUsual, previous, hike: null }
}

export const VERDICT_LABEL: Record<DealVerdict, string> = {
  finto: 'Finto sconto',
  vero: 'Sconto vero',
  minimo: 'Minimo di 90 giorni',
  rincaro: 'Più caro del solito',
  normale: 'Prezzo normale',
}

/** Frase breve per l'utente, in italiano. */
export function explainDeal(a: DealAnalysis, fmt: (n: number) => string): string {
  switch (a.verdict) {
    case 'finto':
      return `Prima era ${fmt(a.usual)}, dal ${shortDay(a.hike!.from)} l'hanno alzato a ${fmt(a.hike!.price)} e ora lo "scontano" a ${fmt(a.current)}: è il prezzo di sempre.`
    case 'vero':
      return `${fmt(a.current)} contro i soliti ${fmt(a.usual)} (${a.pctVsUsual}%). Sconto vero.`
    case 'minimo':
      return `${fmt(a.current)}: il prezzo più basso degli ultimi ${a.days} giorni (di solito ${fmt(a.usual)}). Se si conserva, fai scorta.`
    case 'rincaro':
      return `${fmt(a.current)} contro i soliti ${fmt(a.usual)} (+${a.pctVsUsual}%). Se puoi, aspetta o prendi un'alternativa.`
    default:
      return `${fmt(a.current)}, in linea col solito.`
  }
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })
