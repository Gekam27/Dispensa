import { getData, type Category, type Chain, type Item, type LineSpend, type Receipt, type UserSettings } from '../../data'
import { useAsync } from '../../ui/hooks'

export interface DashData {
  chains: Chain[]
  categories: Category[]
  items: Item[]
  lines: LineSpend[]
  receipts: Receipt[]
  settings: UserSettings
  chainName: (id?: string | null) => string
  categoryName: (id?: string | null) => string
  item: (id?: string | null) => Item | undefined
  chainColor: (id: string) => string
}

// Slot categoriali in ordine fisso (palette validata per daltonismo). Il colore segue la catena, non la classifica:
// prima le catene dove hai comprato (in ordine di catena), poi le altre. Oltre l'ottava: grigio.
const SLOTS = ['var(--d-s1)', 'var(--d-s2)', 'var(--d-s3)', 'var(--d-s4)', 'var(--d-s5)', 'var(--d-s6)', 'var(--d-s7)', 'var(--d-s8)']

// Cache breve: passare da una vista all'altra non rifà sei query.
let cache: { at: number; p: Promise<DashData> } | null = null

/** Da chiamare dopo aver salvato o cancellato uno scontrino: la prossima vista ricarica. */
export function invalidateDashboard() {
  cache = null
}

export function useDashboard() {
  const res = useAsync(() => {
    if (!cache || Date.now() - cache.at > 60_000) cache = { at: Date.now(), p: load() }
    cache.p.catch(() => { cache = null })
    return cache.p
  }, [])
  return { ...res, reload: () => { cache = null; res.reload() } }
}

async function load(): Promise<DashData> {
  {
    const ds = await getData()
    const [chains, categories, items, lines, receipts, settings] = await Promise.all([
      ds.listChains(), ds.listCategories(), ds.listItems(), ds.listLineSpend(), ds.listReceipts(), ds.getSettings(),
    ])
    const used = new Set(lines.map((l) => l.chain_id))
    const order = [...chains].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || a.sort - b.sort).map((c) => c.id)
    const chainById = new Map(chains.map((c) => [c.id, c]))
    const catById = new Map(categories.map((c) => [c.id, c]))
    const itemById = new Map(items.map((i) => [i.id, i]))
    return {
      chains, categories, items, lines, receipts, settings,
      chainName: (id) => (id && chainById.get(id)?.name) || 'Altro',
      categoryName: (id) => (id && catById.get(id)?.name) || 'Non assegnato',
      item: (id) => (id ? itemById.get(id) : undefined),
      chainColor: (id) => SLOTS[order.indexOf(id)] ?? 'var(--d-other)',
    }
  }
}
