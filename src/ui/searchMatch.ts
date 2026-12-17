/** Testo senza accenti e in minuscolo: "Àncora" e "ancora" sono la stessa ricerca. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export interface PickOption {
  id: string
  label: string
  /** Testo grigio accanto al nome (es. l'unità). */
  hint?: string
  /** Altre parole con cui trovarla (es. i termini norvegesi). */
  keywords?: string[]
}

/**
 * Filtra mentre scrivi: prima i nomi che iniziano con il testo ("an" → ananas, anguria),
 * poi quelli con una parola che inizia così, poi quelli che lo contengono,
 * infine quelli trovati solo dalle parole chiave. Senza testo: tutte, in ordine.
 */
export function filterOptions<T extends PickOption>(options: T[], query: string): T[] {
  const q = normalize(query)
  if (!q) return options
  const ranked: { o: T; rank: number }[] = []
  for (const o of options) {
    const name = normalize(o.label)
    let rank = -1
    if (name.startsWith(q)) rank = 0
    else if (name.split(/[\s\-/(),.]+/).some((w) => w.startsWith(q))) rank = 1
    else if (name.includes(q)) rank = 2
    else if (o.keywords?.some((k) => normalize(k).includes(q))) rank = 3
    if (rank >= 0) ranked.push({ o, rank })
  }
  return ranked.sort((a, b) => a.rank - b.rank || a.o.label.localeCompare(b.o.label, 'it')).map((r) => r.o)
}
