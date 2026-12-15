// Abbinamento "per significato" con un piccolo modello multilingue che gira nel browser (facoltativo).
// Serve quando una riga non somiglia a niente di già visto: "SJAMPINJONG" non ha parole in comune con
// "Funghi", ma il modello sa che sono la stessa cosa. Il modello è iniettato: qui solo la logica, testabile.

import type { Item, Unit } from '../../../data/types'
import { dictionaryVoci, productWords, type Suggestion } from './mapping'

export interface Embedder {
  /** Vettori normalizzati (lunghezza 1), uno per testo. */
  embed(texts: string[], kind: 'query' | 'passage'): Promise<number[][]>
}

export interface SemanticTarget {
  text: string
  itemId: string | null
  newItem?: { name: string; category_id: string; unit: Unit }
}

/** Cosa può diventare una riga: le tue voci (nome + parole confermate) e le voci del dizionario non ancora create. */
export function semanticTargets(items: Item[]): SemanticTarget[] {
  const live = items.filter((i) => !i.archived)
  const have = new Set(live.map((i) => i.name.toLowerCase()))
  const dict = new Map(dictionaryVoci().map((d) => [d.name.toLowerCase(), d]))
  return [
    ...live.map((i) => {
      const kws = dict.get(i.name.toLowerCase())?.keywords ?? ''
      return { text: [i.name, ...i.search_terms, kws].filter(Boolean).join(', '), itemId: i.id }
    }),
    ...dictionaryVoci().filter((d) => !have.has(d.name.toLowerCase())).map((d) => ({
      text: `${d.name}, ${d.keywords.split(' ').join(', ')}`, itemId: null,
      newItem: { name: d.name, category_id: d.category_id, unit: d.unit },
    })),
  ]
}

const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)

/** Soglia di somiglianza (modelli e5: i testi senza relazione stanno sotto ~0.78). */
export const SEMANTIC_MIN = 0.82

/**
 * Proposte per significato, una per nome (null se niente supera la soglia). Sempre da confermare.
 * @param cache vettori dei bersagli già calcolati, per testo (riusati tra uno scontrino e l'altro)
 */
export async function semanticSuggest(names: string[], targets: SemanticTarget[], embedder: Embedder,
  cache = new Map<string, number[]>()): Promise<(Suggestion | null)[]> {
  const queries = names.map((n) => productWords(n.replace(/\./g, ' ')))
  if (!targets.length || !queries.some(Boolean)) return names.map(() => null)
  const missing = [...new Set(targets.map((t) => t.text))].filter((t) => !cache.has(t))
  if (missing.length) (await embedder.embed(missing, 'passage')).forEach((v, i) => cache.set(missing[i], v))
  const asked = queries.filter(Boolean)
  const qv = await embedder.embed(asked, 'query')
  return queries.map((q) => {
    if (!q) return null
    const v = qv[asked.indexOf(q)]
    let best: { t: SemanticTarget; s: number } | null = null
    for (const t of targets) {
      const s = cos(v, cache.get(t.text)!)
      if (!best || s > best.s) best = { t, s }
    }
    if (!best || best.s < SEMANTIC_MIN) return null
    return {
      itemId: best.t.itemId, ...(best.t.newItem ? { newItem: best.t.newItem } : {}),
      source: 'semantic', score: Math.round(best.s * 100) / 100, needsConfirmation: true,
    }
  })
}
