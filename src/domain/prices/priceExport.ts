// "Esporta prezzi": l'ultimo prezzo pagato per ogni voce e catena, in un .md nello stesso formato del
// resoconto dei vecchi scontrini (una tabella per catena). Si ricarica con un tocco da
// Scontrini › Importa › "Prezzi dai tuoi vecchi scontrini": crea le voci che mancano e salta i doppioni.

import type { Chain, CurrentPrice, Item } from '../../data/types'
import { PRICE_EXPORT_COLUMNS } from './priceHistory.ts'

const kr = (n: number) => n.toFixed(2).replace('.', ',')
const qty = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',')
const cell = (s: string) => s.replace(/\|/g, '/').trim()
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`


export interface PriceExport {
  markdown: string
  /** Righe (voce + catena) nel file. */
  rows: number
}

/**
 * Solo i prezzi tuoi (fonte 'receipt': scontrini e resoconti), non quelli di Kassalapp né i prezzi
 * base. v_current_prices dà già l'ultimo per voce e catena. Voci archiviate escluse.
 */
export function buildPriceExport(
  items: Pick<Item, 'id' | 'name' | 'unit' | 'category_id' | 'archived'>[],
  chains: Pick<Chain, 'id' | 'name' | 'sort'>[],
  current: Pick<CurrentPrice, 'item_id' | 'chain_id' | 'price' | 'price_per_unit' | 'source' | 'observed_at'>[],
  today = new Date().toISOString().slice(0, 10),
): PriceExport {
  const itemById = new Map(items.filter((i) => !i.archived).map((i) => [i.id, i]))
  const byChain = new Map<string, string[][]>()
  let rows = 0
  const mine = current
    .filter((p) => p.source === 'receipt' && itemById.has(p.item_id) && p.price_per_unit > 0)
    .map((p) => ({ p, item: itemById.get(p.item_id)! }))
    .sort((a, b) => a.item.name.localeCompare(b.item.name, 'it'))
  for (const { p, item } of mine) {
    const u = item.unit
    const size = p.price > 0 ? p.price / p.price_per_unit : 0
    const pack = size > 0 ? `${qty(size)} ${u} a ${kr(p.price)} kr` : ''
    const row = [cell(item.name), '', `${kr(p.price_per_unit)} kr/${u}`, pack, dmy(p.observed_at), `categoria: ${item.category_id ?? 'altro'}`]
    byChain.set(p.chain_id, [...(byChain.get(p.chain_id) ?? []), row])
    rows++
  }
  const sorted = [...byChain.keys()].sort((a, b) => {
    const ca = chains.find((c) => c.id === a), cb = chains.find((c) => c.id === b)
    return (ca?.sort ?? 999) - (cb?.sort ?? 999)
  })
  const parts = [
    `# Prezzi esportati da Dispensa (${dmy(today)})`,
    '',
    "Ultimo prezzo pagato per ogni voce e catena. Per ricaricarlo: Scontrini › Importa › Prezzi dai tuoi vecchi scontrini. I doppioni vengono saltati.",
  ]
  for (const id of sorted) {
    const name = chains.find((c) => c.id === id)?.name ?? id
    parts.push('', `## ${name}`, '', PRICE_EXPORT_COLUMNS, ...byChain.get(id)!.map((r) => `| ${r.join(' | ')} |`))
  }
  return { markdown: parts.join('\n') + '\n', rows }
}
