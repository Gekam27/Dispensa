// Abbinamento che impara: ogni riga confermata (riga di scontrino → voce) diventa un esempio.
// Le righe nuove si confrontano con gli esempi per somiglianza di parole e pezzi di parola (TF-IDF su trigrammi),
// così "KYLL.FILET 2PK" trova "Pollo" anche se l'hai confermato una volta come "KYLLINGFILET 400G".
// Tutto in memoria sul telefono: niente rete, niente servizi esterni, si costruisce in pochi millisecondi.

import { productWords } from './mapping'

export interface Example {
  name: string
  itemId: string
  chainId?: string | null
  /** ISO: a parità di parole vince la correzione più recente. */
  at?: string | null
}

export interface Prediction {
  itemId: string
  /** 0..1: quanto la riga somiglia agli esempi della voce vincente. */
  score: number
  /** 0..1: quota dei voti dei vicini andata alla voce vincente (1 = nessun dubbio). */
  margin: number
  /** Esempio più vicino, da mostrare ("simile a ..."). */
  nearest: string
}

const fold = (w: string) => w.replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').replace(/[äö]/g, (c) => (c === 'ä' ? 'a' : 'o'))

/** Parole del prodotto, anche spezzate dai punti delle abbreviazioni ("kyll.filet" → "kyll filet"). */
export function features(name: string): Map<string, number> {
  const words = fold(productWords(String(name).replace(/\./g, ' ')))
  const f = new Map<string, number>()
  const add = (k: string, w: number) => f.set(k, (f.get(k) ?? 0) + w)
  if (!words) return f
  const ws = words.split(' ')
  for (const w of ws) {
    add(`w:${w}`, 1)
    // le abbreviazioni tengono l'inizio della parola: "kj." ~ "kjøttdeig", "kyll." ~ "kylling"
    add(`p:${w.slice(0, 2)}`, 0.5)
  }
  // parola intera senza spazi: "kyll filet" ~ "kyllingfilet"
  const glued = ` ${ws.join('')} `
  for (let i = 0; i < glued.length - 2; i++) add(`c:${glued.slice(i, i + 3)}`, 0.5)
  for (const w of ws) {
    const p = ` ${w} `
    for (let i = 0; i < p.length - 3; i++) add(`q:${p.slice(i, i + 4)}`, 0.5)
  }
  return f
}

type Vec = Map<string, number>

function normalize(v: Vec): Vec {
  let n = 0
  for (const x of v.values()) n += x * x
  n = Math.sqrt(n) || 1
  for (const [k, x] of v) v.set(k, x / n)
  return v
}

function dot(a: Vec, b: Vec): number {
  const [s, l] = a.size < b.size ? [a, b] : [b, a]
  let d = 0
  for (const [k, x] of s) {
    const y = l.get(k)
    if (y) d += x * y
  }
  return d
}

interface Stored { key: string; name: string; itemId: string; chainId: string | null; weight: number; vec: Vec }

export class LineLearner {
  private readonly rows: Stored[]
  private readonly idf: Map<string, number>
  private readonly meanIdf: number
  private constructor(rows: Stored[], idf: Map<string, number>) {
    this.rows = rows
    this.idf = idf
    this.meanIdf = idf.size ? [...idf.values()].reduce((a, b) => a + b, 0) / idf.size : 1
  }

  get size() { return this.rows.length }

  /** Costruisce il modello dagli esempi. Stesse parole → conta solo la voce scelta più di recente (la tua correzione). */
  static build(examples: Example[]): LineLearner {
    const byKey = new Map<string, { ex: Example; count: number; f: Map<string, number> }>()
    const sorted = [...examples].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))
    for (const ex of sorted) {
      const f = features(ex.name)
      if (!f.size) continue
      const key = [...f.keys()].filter((k) => k.startsWith('w:')).sort().join(' ')
      const prev = byKey.get(key)
      if (prev && prev.ex.itemId === ex.itemId) prev.count++
      byKey.set(key, { ex, count: prev && prev.ex.itemId === ex.itemId ? prev.count : 1, f })
    }
    const df = new Map<string, number>()
    for (const { f } of byKey.values()) for (const k of f.keys()) df.set(k, (df.get(k) ?? 0) + 1)
    const n = byKey.size
    const idf = new Map([...df].map(([k, d]) => [k, Math.log((n + 1) / (d + 0.5))]))
    const rows = [...byKey].map(([key, { ex, count, f }]) => ({
      key, name: ex.name, itemId: ex.itemId, chainId: ex.chainId ?? null, weight: 1 + Math.log(count),
      vec: normalize(new Map([...f].map(([k, x]) => [k, x * (idf.get(k) ?? 0)]))),
    }))
    return new LineLearner(rows, idf)
  }

  private vector(name: string): Vec {
    // pezzi mai visti: peso medio (contano nel dire "diversa", ma non schiacciano i pezzi in comune)
    const fallback = this.meanIdf
    return normalize(new Map([...features(name)].map(([k, x]) => [k, x * (this.idf.get(k) ?? fallback)])))
  }

  /** Voce più probabile per una riga, dai 5 esempi più simili. null se nessuno somiglia abbastanza. */
  predict(name: string, chainId?: string | null, k = 5): Prediction | null {
    if (!this.rows.length) return null
    const v = this.vector(name)
    if (!v.size) return null
    const near = this.rows
      .map((r) => ({ r, s: dot(v, r.vec) * (chainId && r.chainId === chainId ? 1.03 : 1) }))
      .filter((x) => x.s >= 0.25)
      .sort((a, b) => b.s - a.s)
      .slice(0, k)
    if (!near.length) return null
    const votes = new Map<string, number>()
    for (const { r, s } of near) votes.set(r.itemId, (votes.get(r.itemId) ?? 0) + s * s * r.weight)
    const total = [...votes.values()].reduce((a, b) => a + b, 0)
    const [itemId, best] = [...votes].sort((a, b) => b[1] - a[1])[0]
    const top = near.find((x) => x.r.itemId === itemId)!
    return { itemId, score: Math.min(1, Math.round(top.s * 100) / 100), margin: Math.round((best / total) * 100) / 100, nearest: top.r.name }
  }
}
