import '../dashboard/dashboard.css'
import { getData, type Chain, type CurrentPrice, type HomeState, type Item, type LineSpend, type UserSettings } from '../../data'
import { useAsync } from '../../ui/hooks'

export interface HomeData {
  chains: Chain[]
  items: Item[]
  lines: LineSpend[]
  prices: CurrentPrice[]
  settings: UserSettings
  home: HomeState
  chainName: (id?: string | null) => string
  itemName: (id: string | null, raw?: string) => string
}

/** Tutto quello che serve alla Home e alle sue pagine (previsione, fantasma, riepilogo). */
export function useHome() {
  return useAsync(load, [])
}

export async function load(): Promise<HomeData> {
  const ds = await getData()
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString()
  const [chains, items, lines, prices, settings, home] = await Promise.all([
    ds.listChains(), ds.listItems(), ds.listLineSpend({ from: since }), ds.listCurrentPrices(), ds.getSettings(), ds.getHomeState(),
  ])
  const chainById = new Map(chains.map((c) => [c.id, c.name]))
  const itemById = new Map(items.map((i) => [i.id, i.name]))
  return {
    chains, items, lines, prices, settings, home,
    chainName: (id) => (id && chainById.get(id)) || 'Altro',
    itemName: (id, raw = '') => (id && itemById.get(id)) || cap(raw.toLowerCase()),
  }
}

export async function saveHome(patch: Partial<HomeState>) {
  return (await getData()).saveHomeState(patch)
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
