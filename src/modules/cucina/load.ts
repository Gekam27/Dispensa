import { getData, type Chain, type Price } from '../../data'
import type { Ingredient } from '../../domain/cucina/catalog'
import { isoWeek } from '../../domain/cucina/menu'
import { ingredientPrices, loyaltyByChain, matchIngredients, priceStats, type ItemPriceStats } from '../../domain/cucina/prices'

export const today = () => new Date().toISOString().slice(0, 10)

/** Tutto quello che serve a menu e Indice Nonna: ingredienti collegati alle voci, con prezzo e calo. */
export async function loadKitchen() {
  const ds = await getData()
  const [items, chains, loyalty] = await Promise.all([ds.listItems(), ds.listChains(), ds.listLoyalty()])
  const match = matchIngredients(items)
  const loyaltyMap = loyaltyByChain(chains, loyalty)
  const itemIds = [...new Set(match.values())]
  const histories = await Promise.all(itemIds.map((id) => ds.listPriceHistory(id)))
  const history = new Map<string, Price[]>(itemIds.map((id, k) => [id, histories[k]]))
  const stats = new Map<string, ItemPriceStats | null>(itemIds.map((id) => [id, priceStats(history.get(id)!, today(), loyaltyMap)]))
  return {
    prices: ingredientPrices(match, stats),
    history,
    loyalty: loyaltyMap,
    chainById: new Map<string, Chain>(chains.map((c) => [c.id, c])),
    match,
    week: isoWeek(new Date()),
    today: today(),
  }
}

export type Kitchen = Awaited<ReturnType<typeof loadKitchen>>

/** Crea la voce per un ingrediente, con le parole norvegesi: il sync giornaliero inizierà a cercarne i prezzi. */
export async function followIngredient(ing: Ingredient) {
  const ds = await getData()
  await ds.saveItem({ name: ing.name, category_id: ing.category, unit: ing.unit, search_terms: ing.nor, archived: false })
}

