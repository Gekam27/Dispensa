import type { IngredientPrice } from './prices'
import { RECIPES, type DishKind, type Recipe } from './recipes'

// Menu al contrario: non scegli il piatto e poi cerchi gli ingredienti,
// parti da quello che questa settimana costa meno del solito e scegli i piatti che lo usano.

/** Un calo conta solo da qui in su (5 %): sotto è rumore. */
export const MIN_DROP = 0.05

export interface DishCost {
  perPortion: number
  /** Quota del costo coperta da prezzi veri (non stime), 0..1. */
  known: number
}

export function recipeCost(recipe: Recipe, prices: Map<string, IngredientPrice>): DishCost {
  let total = 0
  let known = 0
  for (const x of recipe.ingredients) {
    const p = prices.get(x.id)!
    const c = x.qty * p.perUnit
    total += c
    if (!p.estimated) known += c
  }
  return { perPortion: Math.round(total * 100) / 100, known: total ? known / total : 0 }
}

export interface MenuDish {
  recipe: Recipe
  cost: DishCost
  /** Ingredienti scesi di prezzo, dal calo più forte. */
  drops: { id: string; name: string; drop: number; chainId: string | null }[]
  /** Calo pesato sul costo del piatto: quanto il piatto costa meno del solito, circa. */
  score: number
  reason: 'calo' | 'economico'
}

export function scoreRecipe(recipe: Recipe, prices: Map<string, IngredientPrice>): MenuDish {
  const cost = recipeCost(recipe, prices)
  let score = 0
  const drops: MenuDish['drops'] = []
  for (const x of recipe.ingredients) {
    const p = prices.get(x.id)!
    if (p.drop == null) continue
    score += ((x.qty * p.perUnit) / (cost.perPortion || 1)) * p.drop
    if (p.drop >= MIN_DROP) drops.push({ id: x.id, name: p.ingredient.name, drop: p.drop, chainId: p.chainId })
  }
  drops.sort((a, b) => b.drop - a.drop)
  return { recipe, cost, drops, score, reason: drops.length ? 'calo' : 'economico' }
}

/** Numero della settimana ISO, per far ruotare i piatti di riserva da una settimana all'altra. */
export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1)
  return Math.ceil(((t.getTime() - y0) / 86_400_000 + 1) / 7)
}

const MAX_PER_KIND: Record<DishKind, number> = { primo: 2, risotto: 1, zuppa: 1, secondo: 2, unico: 1 }

/**
 * I piatti della settimana: prima quelli con ingredienti scesi di prezzo (calo pesato più alto),
 * vari per tipo e mai due volte lo stesso ingrediente principale; se non bastano,
 * i piatti più economici a porzione, a rotazione settimanale.
 */
export function weeklyMenu(prices: Map<string, IngredientPrice>, opts: { size?: number; week?: number; recipes?: Recipe[] } = {}): MenuDish[] {
  const size = opts.size ?? 4
  const week = opts.week ?? isoWeek(new Date())
  const scored = (opts.recipes ?? RECIPES).map((r) => scoreRecipe(r, prices))
  const picked: MenuDish[] = []
  const mains = new Set<string>()
  const kinds = new Map<DishKind, number>()
  const tryAdd = (d: MenuDish) => {
    const main = d.recipe.ingredients[0].id
    if (picked.length >= size || mains.has(main) || (kinds.get(d.recipe.kind) ?? 0) >= MAX_PER_KIND[d.recipe.kind]) return
    picked.push(d)
    mains.add(main)
    kinds.set(d.recipe.kind, (kinds.get(d.recipe.kind) ?? 0) + 1)
  }
  scored
    .filter((d) => d.drops.length && d.score > 0)
    .sort((a, b) => b.score - a.score || a.cost.perPortion - b.cost.perPortion)
    .forEach(tryAdd)
  // Riserva: la metà più economica, fatta girare in base alla settimana.
  const cheap = scored.filter((d) => !picked.includes(d)).sort((a, b) => a.cost.perPortion - b.cost.perPortion)
  const pool = cheap.slice(0, Math.max(size * 3, Math.ceil(cheap.length / 2)))
  for (let k = 0; k < pool.length && picked.length < size; k++) tryAdd({ ...pool[(k + week * 3) % pool.length], reason: 'economico' })
  return picked
}

/** Lista della spesa del menu per un certo numero di porzioni a piatto, ingredienti sommati. */
export function shoppingFor(dishes: MenuDish[], portions: number, prices: Map<string, IngredientPrice>) {
  const qty = new Map<string, number>()
  for (const d of dishes) for (const x of d.recipe.ingredients) qty.set(x.id, (qty.get(x.id) ?? 0) + x.qty * portions)
  return [...qty].map(([id, q]) => {
    const p = prices.get(id)!
    return { id, name: p.ingredient.name, unit: p.ingredient.unit, qty: q, cost: q * p.perUnit, estimated: p.estimated, chainId: p.chainId }
  }).sort((a, b) => b.cost - a.cost)
}
