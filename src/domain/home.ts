import type { CurrentPrice, Forecast, LineSpend } from '../data/types'
import { DAY, paidPoints, type PaidPoint } from './dashboard'

// Calcoli della Home: kr al giorno fino al Lånekassen, scontrino previsto, spesa fantasma,
// riepilogo settimanale, sfida di fine mese. Tutti puri, come domain/dashboard.ts.

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** YYYY-MM-DD nel fuso locale (non toISOString, che è UTC). */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)

// ───────────── Lånekassen ─────────────

/** Domenica di Pasqua (algoritmo anonimo gregoriano). */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(y, month - 1, day)
}

/** Festivi norvegesi (le banche sono chiuse). */
export function norwegianHolidays(y: number): Set<string> {
  const e = easter(y)
  const moving = [-3, -2, 0, 1, 39, 49, 50].map((n) => ymd(addDays(e, n)))
  return new Set([`${y}-01-01`, `${y}-05-01`, `${y}-05-17`, `${y}-12-25`, `${y}-12-26`, ...moving])
}

/**
 * Giorno in cui arrivano i soldi nel mese dato: il `day` (di solito il 15), anticipato
 * al giorno lavorativo prima se cade di sabato, domenica o festivo (come fa Lånekassen).
 */
export function paydayIn(year: number, month: number, day = 15) {
  const last = new Date(year, month + 1, 0).getDate()
  let d = new Date(year, month, Math.min(day, last))
  const hol = norwegianHolidays(year)
  while (d.getDay() === 0 || d.getDay() === 6 || hol.has(ymd(d))) d = addDays(d, -1)
  return d
}

/** Ultimo pagamento arrivato (oggi compreso) e prossimo. */
export function payPeriod(now: Date, day = 15) {
  const today = startOfDay(now)
  let prev = paydayIn(today.getFullYear(), today.getMonth(), day)
  if (prev > today) prev = paydayIn(today.getFullYear(), today.getMonth() - 1, day)
  let next = paydayIn(prev.getFullYear(), prev.getMonth() + 1, day)
  if (next <= today) next = paydayIn(next.getFullYear(), next.getMonth() + 1, day)
  return { prev, next }
}

export interface Allowance {
  /** Kr al giorno da oggi fino al giorno prima del prossimo pagamento. */
  perDay: number
  /** Quanto resta per oggi (perDay meno quanto già speso oggi; può essere negativo). */
  todayLeft: number
  spentToday: number
  /** Spesa dal giorno del pagamento a oggi compreso. */
  spent: number
  left: number
  daysLeft: number
  prev: Date
  next: Date
}

/**
 * "Un solo numero": quanto puoi spendere al giorno fino al prossimo Lånekassen.
 * Il budget del periodo è quello mensile (da un pagamento all'altro). Il numero di oggi non cambia
 * se spendi oggi: cambia domani, così non "punisce" la spesa appena fatta.
 */
export function dailyAllowance(lines: Pick<LineSpend, 'purchased_at' | 'real_total'>[], budget: number, now: Date, payday = 15): Allowance {
  const { prev, next } = payPeriod(now, payday)
  const today = startOfDay(now)
  let before = 0, spentToday = 0
  for (const l of lines) {
    const t = new Date(l.purchased_at)
    if (t < prev || t >= addDays(today, 1)) continue
    if (t >= today) spentToday += l.real_total
    else before += l.real_total
  }
  const daysLeft = Math.max(1, daysBetween(today, next))
  const perDay = Math.max(0, budget - before) / daysLeft
  const spent = before + spentToday
  return { perDay, todayLeft: perDay - spentToday, spentToday, spent, left: budget - spent, daysLeft, prev, next }
}

// ───────────── Scontrino previsto ─────────────

export interface ForecastResult {
  forecast: Forecast
  receipt_id: string
  purchased_at: string
  chain_id: string
  actual: number
  /** actual − previsto: positivo = hai speso di più. */
  diff: number
  unplanned: { raw_name: string; item_id: string | null; real_total: number }[]
  unplannedTotal: number
}

/** Spesa vera per scontrino, dalle righe di v_line_spend. */
function receiptsFrom(lines: LineSpend[]) {
  const by = new Map<string, { id: string; chain_id: string; purchased_at: string; lines: LineSpend[] }>()
  for (const l of lines) {
    const r = by.get(l.receipt_id) ?? { id: l.receipt_id, chain_id: l.chain_id, purchased_at: l.purchased_at, lines: [] }
    r.lines.push(l)
    by.set(l.receipt_id, r)
  }
  return [...by.values()].sort((a, b) => a.purchased_at.localeCompare(b.purchased_at))
}

/**
 * Abbina ogni previsione al primo scontrino dopo (entro 3 giorni, della stessa catena se indicata)
 * e calcola lo scarto. Uno scontrino serve una sola previsione.
 */
export function evaluateForecasts(forecasts: Forecast[], lines: LineSpend[]): { results: ForecastResult[]; open: Forecast[] } {
  const receipts = receiptsFrom(lines)
  const used = new Set<string>()
  const results: ForecastResult[] = []
  const open: Forecast[] = []
  for (const f of [...forecasts].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const from = new Date(f.created_at).getTime()
    // Lo scontrino ha spesso solo l'ora della cassa: accettiamo anche fino a 2 ore prima della previsione.
    const r = receipts.find((r) => {
      const t = new Date(r.purchased_at).getTime()
      return !used.has(r.id) && t >= from - 2 * 3_600_000 && t - from <= 3 * DAY && (!f.chain_id || f.chain_id === r.chain_id)
    })
    if (!r) { open.push(f); continue }
    used.add(r.id)
    const actual = r.lines.reduce((s, l) => s + l.real_total, 0)
    const planned = new Set(f.planned_item_ids)
    const unplanned = planned.size
      ? r.lines.filter((l) => !l.item_id || !planned.has(l.item_id)).map(({ raw_name, item_id, real_total }) => ({ raw_name, item_id, real_total }))
      : []
    results.push({
      forecast: f, receipt_id: r.id, purchased_at: r.purchased_at, chain_id: r.chain_id, actual, diff: actual - f.amount,
      unplanned, unplannedTotal: unplanned.reduce((s, l) => s + l.real_total, 0),
    })
  }
  return { results: results.reverse(), open: open.reverse() }
}

/** Quanto ci azzecchi: scarto medio in % sulle ultime `n` previsioni. */
export function forecastAccuracy(results: ForecastResult[], n = 10) {
  const last = results.slice(0, n).filter((r) => r.forecast.amount > 0)
  if (!last.length) return null
  const avg = last.reduce((s, r) => s + r.diff / r.forecast.amount, 0) / last.length
  return { count: last.length, avgOver: avg }
}

/** Stima della spesa per le voci scelte: per ognuna, l'ultimo importo pagato (spesa vera). */
export function suggestAmount(itemIds: string[], lines: LineSpend[]) {
  const last = new Map<string, LineSpend>()
  for (const l of lines) {
    if (!l.item_id) continue
    const cur = last.get(l.item_id)
    if (!cur || l.purchased_at > cur.purchased_at) last.set(l.item_id, l)
  }
  return itemIds.reduce((s, id) => s + (last.get(id)?.real_total ?? 0), 0)
}

// ───────────── Spesa fantasma ─────────────

export interface GhostLine { line: LineSpend; best: PaidPoint | { chain_id: string; ppu: number; t: number }; loss: number }
export interface Ghost {
  actual: number
  ghost: number
  loss: number
  /** Giorni coperti dagli scontrini (dal primo a oggi, massimo `days`). */
  coveredDays: number
  /** Perdita riportata a un anno intero se hai meno di un anno di scontrini. */
  yearly: number
  byItem: { item_id: string; loss: number; count: number; bestChain: string }[]
  byChain: { chain_id: string; loss: number }[]
  lines: GhostLine[]
}

/**
 * "Spesa fantasma": lo stesso carrello comprato nel modo più furbo. Per ogni riga con voce e formato,
 * il prezzo al kg/l/pz più basso visto (tuoi scontrini in ogni catena, e prezzi API) entro ±`windowDays`.
 * Senza tragitti né bonus diversi tra catene: è il tetto di quello che potevi risparmiare.
 */
export function ghostBasket(lines: LineSpend[], prices: CurrentPrice[], now: Date, days = 365, windowDays = 21): Ghost {
  const since = now.getTime() - days * DAY
  const all = paidPoints(lines)
  const api = prices.map((p) => ({ item_id: p.item_id, chain_id: p.chain_id, t: fromYmd(p.observed_at).getTime() + DAY / 2, ppu: p.price_per_unit }))
  const byItemPts = new Map<string, { chain_id: string; t: number; ppu: number }[]>()
  for (const p of [...all, ...api]) byItemPts.set(p.item_id, [...(byItemPts.get(p.item_id) ?? []), p])

  let actual = 0, loss = 0, first = now.getTime()
  const out: GhostLine[] = []
  for (const l of lines) {
    const t = Date.parse(l.purchased_at)
    if (t < since || t > now.getTime()) continue
    first = Math.min(first, t)
    actual += l.real_total
    const mine = paidPoints([l])[0]
    if (!mine) continue
    let best: { chain_id: string; t: number; ppu: number } | undefined
    for (const p of byItemPts.get(mine.item_id) ?? []) {
      if (Math.abs(p.t - t) > windowDays * DAY || p.ppu <= 0) continue
      if (!best || p.ppu < best.ppu) best = p
    }
    if (!best || best.ppu >= mine.ppu * 0.995) continue
    const lineLoss = l.real_total * (1 - best.ppu / mine.ppu)
    loss += lineLoss
    out.push({ line: l, best, loss: lineLoss })
  }
  const coveredDays = Math.max(1, Math.min(days, Math.ceil((now.getTime() - first) / DAY)))
  const items = new Map<string, { loss: number; count: number; chains: Map<string, number> }>()
  const chains = new Map<string, number>()
  for (const g of out) {
    const id = g.line.item_id!
    const it = items.get(id) ?? { loss: 0, count: 0, chains: new Map() }
    it.loss += g.loss
    it.count++
    it.chains.set(g.best.chain_id, (it.chains.get(g.best.chain_id) ?? 0) + g.loss)
    items.set(id, it)
    chains.set(g.line.chain_id, (chains.get(g.line.chain_id) ?? 0) + g.loss)
  }
  return {
    actual, ghost: actual - loss, loss, coveredDays, yearly: (loss / coveredDays) * 365,
    byItem: [...items].map(([item_id, v]) => ({
      item_id, loss: v.loss, count: v.count, bestChain: [...v.chains].sort((a, b) => b[1] - a[1])[0][0],
    })).sort((a, b) => b.loss - a.loss),
    byChain: [...chains].map(([chain_id, l]) => ({ chain_id, loss: l })).sort((a, b) => b.loss - a.loss),
    lines: out.sort((a, b) => b.loss - a.loss),
  }
}

// ───────────── Riepilogo settimanale ─────────────

export interface WeekRecap {
  start: Date
  end: Date
  total: number
  prevTotal: number
  receipts: number
  days: number
  byChain: { chain_id: string; total: number }[]
  topItems: { item_id: string | null; name: string; total: number }[]
  /** Bonus fedeltà guadagnato (prezzo di cassa − spesa vera). */
  bonus: number
  /** Quanto potevi risparmiare questa settimana (spesa fantasma). */
  loss: number
}

/** Riepilogo della settimana (lunedì–domenica) che inizia a `start`. */
export function weekRecap(lines: LineSpend[], prices: CurrentPrice[], start: Date, itemName: (id: string | null, raw: string) => string): WeekRecap {
  const end = addDays(start, 7)
  const inWeek = (l: LineSpend, a: Date, b: Date) => { const t = new Date(l.purchased_at); return t >= a && t < b }
  const week = lines.filter((l) => inWeek(l, start, end))
  const prev = lines.filter((l) => inWeek(l, addDays(start, -7), start))
  const sum = (ls: LineSpend[]) => ls.reduce((s, l) => s + l.real_total, 0)
  const chains = new Map<string, number>()
  const items = new Map<string, { item_id: string | null; name: string; total: number }>()
  for (const l of week) {
    chains.set(l.chain_id, (chains.get(l.chain_id) ?? 0) + l.real_total)
    const k = l.item_id ?? `raw:${l.raw_name}`
    const it = items.get(k) ?? { item_id: l.item_id, name: itemName(l.item_id, l.raw_name), total: 0 }
    it.total += l.real_total
    items.set(k, it)
  }
  // La spesa fantasma usa i prezzi di tutto lo storico, ma conta solo le righe di questa settimana.
  const ghost = ghostBasket(lines, prices, addDays(end, 0), 7)
  return {
    start, end, total: sum(week), prevTotal: sum(prev),
    receipts: new Set(week.map((l) => l.receipt_id)).size,
    days: new Set(week.map((l) => ymd(new Date(l.purchased_at)))).size,
    byChain: [...chains].map(([chain_id, total]) => ({ chain_id, total })).sort((a, b) => b.total - a.total),
    topItems: [...items.values()].sort((a, b) => b.total - a.total).slice(0, 5),
    bonus: week.reduce((s, l) => s + (l.line_total - l.real_total), 0),
    loss: ghost.loss,
  }
}

// ───────────── Modalità esami e sfida di fine mese ─────────────

export const examActive = (until: string | null, now: Date) => !!until && ymd(now) <= until

/** La sfida si può lanciare negli ultimi `windowDays` giorni prima del pagamento. */
export const CHALLENGE_WINDOW = 10

/** Obiettivo proposto: il numero di oggi, arrotondato in giù ai 5 kr (un po' di margine). */
export const challengeTarget = (perDay: number) => Math.max(0, Math.floor(perDay / 5) * 5)

export interface ChallengeDay { date: string; spent: number; status: 'ok' | 'over' | 'today' | 'future' }

/** Giorno per giorno della sfida: ok se hai speso al massimo l'obiettivo. */
export function challengeDays(c: { start: string; end: string; daily_target: number }, lines: Pick<LineSpend, 'purchased_at' | 'real_total'>[], now: Date) {
  const spent = new Map<string, number>()
  for (const l of lines) { const k = ymd(new Date(l.purchased_at)); spent.set(k, (spent.get(k) ?? 0) + l.real_total) }
  const today = ymd(now)
  const days: ChallengeDay[] = []
  for (let d = fromYmd(c.start); ymd(d) < c.end; d = addDays(d, 1)) {
    const k = ymd(d)
    const s = spent.get(k) ?? 0
    days.push({ date: k, spent: s, status: k > today ? 'future' : s > c.daily_target ? 'over' : k === today ? 'today' : 'ok' })
  }
  const done = days.filter((d) => d.status === 'ok' || d.status === 'over')
  let streak = 0
  for (const d of [...done].reverse()) { if (d.status !== 'ok') break; streak++ }
  return { days, won: done.filter((d) => d.status === 'ok').length, played: done.length, streak, finished: today >= c.end }
}

/** Spesa lampo per la modalità esami: un solo negozio, quello che costa meno per le voci che ti servono. */
export function oneStoreRun(itemIds: string[], prices: CurrentPrice[], typicalQty: (itemId: string) => number) {
  const byChain = new Map<string, { total: number; covered: number }>()
  for (const id of itemIds) {
    for (const p of prices) {
      if (p.item_id !== id) continue
      const c = byChain.get(p.chain_id) ?? { total: 0, covered: 0 }
      c.total += p.price_per_unit * typicalQty(id)
      c.covered++
      byChain.set(p.chain_id, c)
    }
  }
  // Prima la catena che ha più voci, poi la più economica.
  return [...byChain].map(([chain_id, v]) => ({ chain_id, ...v }))
    .sort((a, b) => b.covered - a.covered || a.total - b.total)[0] ?? null
}
