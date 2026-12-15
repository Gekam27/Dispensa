// "La tua inflazione": quanto sono cambiati i prezzi delle cose che compri davvero,
// dai tuoi scontrini, e il confronto con l'indice ufficiale dei prezzi del cibo (SSB).

import type { LineSpend } from '../data/types'
import { pricePerUnit } from './units'

const DAY = 86_400_000

export interface PersonalInflation {
  /** Variazione % del tuo carrello (pesata su quanto spendi per ogni voce). */
  pct: number
  /** Mesi tra il periodo di partenza e quello recente. */
  months: number
  /** Voci confrontate. */
  items: number
  /** Le voci che sono salite o scese di più. */
  movers: { item_id: string; pct: number }[]
  baseFrom: Date
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

/**
 * Prezzo mediano al kg/l/pz negli ultimi `windowDays` (30) contro la stessa voce in un periodo uguale
 * il più lontano possibile, ma non oltre 12 mesi prima. Serve almeno `minMonths` di distanza.
 */
export function personalInflation(
  lines: Pick<LineSpend, 'item_id' | 'purchased_at' | 'line_total' | 'quantity' | 'unit_size'>[],
  now = new Date(), windowDays = 30, minMonths = 2,
): PersonalInflation | null {
  const pts = lines.flatMap((l) => {
    const ppu = l.item_id ? pricePerUnit(l.line_total, l.quantity, l.unit_size) : null
    return ppu === null ? [] : [{ item: l.item_id!, t: Date.parse(l.purchased_at), ppu, spend: l.line_total }]
  })
  if (!pts.length) return null
  const recentFrom = now.getTime() - windowDays * DAY
  const earliest = Math.min(...pts.map((p) => p.t))
  // partenza: 12 mesi prima se ci sono dati, sennò il più indietro possibile
  const baseFrom = Math.max(earliest, recentFrom - 365 * DAY)
  const baseTo = baseFrom + windowDays * DAY
  const months = Math.round((recentFrom - baseFrom) / (30.44 * DAY))
  if (months < minMonths) return null

  const per = new Map<string, { base: number[]; recent: number[]; spend: number }>()
  for (const p of pts) {
    const e = per.get(p.item) ?? { base: [], recent: [], spend: 0 }
    if (p.t >= recentFrom && p.t <= now.getTime()) { e.recent.push(p.ppu); e.spend += p.spend }
    else if (p.t >= baseFrom && p.t < baseTo) e.base.push(p.ppu)
    per.set(p.item, e)
  }
  let w = 0, sum = 0
  const movers: { item_id: string; pct: number }[] = []
  for (const [item_id, e] of per) {
    if (!e.base.length || !e.recent.length) continue
    const change = median(e.recent) / median(e.base) - 1
    w += e.spend
    sum += e.spend * change
    movers.push({ item_id, pct: Math.round(change * 1000) / 10 })
  }
  if (!movers.length || w <= 0) return null
  movers.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
  return { pct: Math.round((sum / w) * 1000) / 10, months, items: movers.length, movers: movers.slice(0, 3), baseFrom: new Date(baseFrom) }
}

// ───────────── SSB: indice dei prezzi al consumo, gruppo "Matvarer" (01.1), tabella 03013 ─────────────
// API aperta e gratuita (PxWebApi v2, licenza CC BY). Non verificata dall'ambiente di sviluppo:
// se la chiamata o la lettura falliscono, la scheda mostra solo la tua inflazione.

export const SSB_URL = 'https://data.ssb.no/api/pxwebapi/v2/tables/03013/data'

/** Mesi "2026M10" → indice, dalla risposta json-stat2. */
export function readSsbSeries(json: unknown): Map<string, number> {
  const j = json as { value?: (number | null)[]; dimension?: Record<string, { category?: { index?: Record<string, number> | string[] } }>; id?: string[]; size?: number[] }
  const out = new Map<string, number>()
  const tid = j?.dimension?.Tid?.category?.index
  if (!tid || !Array.isArray(j.value)) return out
  const months = Array.isArray(tid) ? tid : Object.entries(tid).sort((a, b) => a[1] - b[1]).map(([k]) => k)
  // tutte le altre dimensioni hanno un solo valore: i valori seguono l'ordine dei mesi
  if (j.value.length !== months.length) return out
  months.forEach((m, i) => { const v = j.value![i]; if (typeof v === 'number') out.set(m, v) })
  return out
}

/** Variazione % dell'indice tra il mese di `from` e l'ultimo mese disponibile. */
export function ssbChange(series: Map<string, number>, from: Date): { pct: number; fromMonth: string; toMonth: string } | null {
  if (!series.size) return null
  const keys = [...series.keys()].sort()
  const want = `${from.getFullYear()}M${String(from.getMonth() + 1).padStart(2, '0')}`
  const start = keys.find((k) => k >= want) ?? keys[0]
  const end = keys[keys.length - 1]
  if (start === end) return null
  return { pct: Math.round((series.get(end)! / series.get(start)! - 1) * 1000) / 10, fromMonth: start, toMonth: end }
}

export async function fetchSsbFood(fetcher: typeof fetch = fetch): Promise<Map<string, number>> {
  const KEY = 'dispensa.ssb-mat'
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; data: [string, number][] } | null
    // dati: validi un giorno; tentativo fallito: si riprova dopo un'ora
    if (c && Date.now() - c.at < (c.data.length ? DAY : DAY / 24)) return new Map(c.data)
  } catch { /* cache rovinata: si riscarica */ }
  for (const group of ['01.1', '01']) {
    const q = new URLSearchParams({
      lang: 'no', outputFormat: 'json-stat2',
      'valueCodes[Konsumgrp]': group, 'valueCodes[ContentsCode]': 'KpiIndMnd', 'valueCodes[Tid]': 'top(26)',
    })
    try {
      const res = await fetcher(`${SSB_URL}?${q}`)
      if (!res.ok) continue
      const series = readSsbSeries(await res.json())
      if (series.size) {
        localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data: [...series] }))
        return series
      }
    } catch { /* rete o CORS: si prova l'altro gruppo, poi niente */ }
  }
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data: [] })) } catch { /* pieno */ }
  return new Map()
}
