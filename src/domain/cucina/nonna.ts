import { bestPriceAt, type IngredientPrice, type LoyaltyByChain } from './prices'

// Indice Nonna: quanto costa in Norvegia un cesto fisso di ingredienti italiani,
// al prezzo più basso trovato, e quanto si risparmia con i sostituti che si trovano qui.

export interface Staple {
  id: string
  /** Quantità nel cesto, nell'unità dell'ingrediente. */
  qty: number
  subs: { id: string; note: string }[]
}

export const STAPLES: Staple[] = [
  { id: 'pasta', qty: 1, subs: [] },
  { id: 'passata', qty: 1, subs: [{ id: 'pelati', note: 'Hakkede tomater frullati: stessa salsa, spesso costano meno.' }] },
  { id: 'olio', qty: 0.5, subs: [] },
  { id: 'parmigiano', qty: 0.2, subs: [{ id: 'grana', note: 'Grattugiato sulla pasta quasi nessuno nota la differenza.' }] },
  { id: 'pecorino', qty: 0.15, subs: [{ id: 'grana', note: 'Con un pizzico di sale in più, per carbonara e cacio e pepe.' }] },
  { id: 'guanciale', qty: 0.2, subs: [
    { id: 'sideflesk', note: 'Pancia di maiale a pezzo, tagliata a cubetti: la più vicina al guanciale.' },
    { id: 'pancetta', note: 'Bacon a cubetti: va bene per carbonara e amatriciana.' },
  ] },
  { id: 'mozzarella', qty: 0.25, subs: [{ id: 'pizzaost', note: 'Per pizza e forno sì, per la caprese no.' }] },
  { id: 'ricotta', qty: 0.25, subs: [{ id: 'kesam', note: 'Sgocciolato, per ripieni e dolci.' }] },
  { id: 'mascarpone', qty: 0.25, subs: [{ id: 'kremost', note: 'Con un goccio di panna montata, per il tiramisù.' }] },
  { id: 'prosciutto', qty: 0.1, subs: [{ id: 'spekeskinke', note: 'Il prosciutto crudo norvegese: ottimo col melone.' }] },
  { id: 'arborio', qty: 1, subs: [{ id: 'grotris', note: 'Riso tondo da porridge: fa un risotto cremosissimo.' }] },
  { id: 'panna', qty: 0.3, subs: [{ id: 'matflote', note: 'Più leggera e non si separa in cottura.' }] },
  { id: 'salsiccia', qty: 0.4, subs: [{ id: 'macinato-maiale', note: 'Macinato di maiale con aglio e semi di finocchio.' }] },
  { id: 'caffe', qty: 0.25, subs: [] },
]

export interface NonnaRow {
  staple: Staple
  price: IngredientPrice
  cost: number
  /** Il sostituto più conveniente, se costa meno dell'originale. */
  bestSub: { price: IngredientPrice; note: string; cost: number; saving: number } | null
  subs: { price: IngredientPrice; note: string; cost: number }[]
}

export interface NonnaIndex {
  rows: NonnaRow[]
  total: number
  withSubs: number
  /** Quanti ingredienti del cesto hanno un prezzo vero (gli altri sono stime). */
  pricedCount: number
  /** Variazione rispetto a 30 giorni fa, solo sugli ingredienti con prezzo in entrambe le date. */
  change: { pct: number; over: number } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function nonnaIndex(
  prices: Map<string, IngredientPrice>,
  history: Map<string, Parameters<typeof bestPriceAt>[0]>,
  loyalty: LoyaltyByChain,
  today: string,
  staples: Staple[] = STAPLES,
): NonnaIndex {
  const rows = staples.map((staple): NonnaRow => {
    const price = prices.get(staple.id)!
    const cost = r2(staple.qty * price.perUnit)
    const subs = staple.subs.map((s) => ({ price: prices.get(s.id)!, note: s.note, cost: r2(staple.qty * prices.get(s.id)!.perUnit) }))
    const cheapest = [...subs].sort((a, b) => a.cost - b.cost)[0]
    const bestSub = cheapest && cheapest.cost < cost ? { ...cheapest, saving: r2(cost - cheapest.cost) } : null
    return { staple, price, cost, bestSub, subs }
  })
  const total = r2(rows.reduce((s, x) => s + x.cost, 0))
  const withSubs = r2(rows.reduce((s, x) => s + (x.bestSub?.cost ?? x.cost), 0))

  const past = new Date(Date.parse(today) - 30 * 86_400_000).toISOString().slice(0, 10)
  let now = 0
  let then = 0
  let over = 0
  for (const x of rows) {
    const h = x.price.itemId ? history.get(x.price.itemId) : undefined
    if (!h || x.price.estimated) continue
    const old = bestPriceAt(h, past, loyalty)
    if (!old) continue
    now += x.staple.qty * x.price.perUnit
    then += x.staple.qty * old.perUnit
    over++
  }
  return {
    rows,
    total,
    withSubs,
    pricedCount: rows.filter((x) => !x.price.estimated).length,
    change: then > 0 ? { pct: now / then - 1, over } : null,
  }
}
