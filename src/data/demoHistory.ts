import type { DataSource } from './source'
import type { NewRow, Price, Unit } from './types'

// ~4 mesi di scontrini finti ma realistici per la modalità demo, così la dashboard ha qualcosa da mostrare.
// Deterministico (seed fisso): stessi numeri a ogni avvio, relativi alla data di oggi.

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CHAIN_MULT: Record<string, number> = { rema: 1.0, kiwi: 0.99, 'coop-extra': 1.01, 'coop-prix': 1.05, bunnpris: 1.13, meny: 1.17 }
const CHAIN_WEIGHT: [string, number][] = [['rema', 0.35], ['kiwi', 0.3], ['coop-extra', 0.15], ['coop-prix', 0.1], ['bunnpris', 0.07], ['meny', 0.03]]

// nome, categoria, unità, kr per unità, formato, testo scontrino, ogni quanti giorni, pant per pezzo
type Spec = [string, string, Unit, number, number, string, number, number?]
const SPECS: Spec[] = [
  ['Macinato', 'carne', 'kg', 130, 0.4, 'KJØTTDEIG 400G', 7],
  ['Petto di pollo', 'carne', 'kg', 180, 1, 'KYLLINGFILET 1KG', 10],
  ['Bacon', 'carne', 'kg', 230, 0.15, 'BACON SKIVET 150G', 14],
  ['Salmone', 'pesce', 'kg', 220, 0.5, 'LAKSEFILET 500G', 15],
  ['Latte', 'latticini', 'l', 23, 1.75, 'LETTMELK 1,75L', 5],
  ['Yogurt', 'latticini', 'l', 35, 1, 'YOGHURT NATURELL 1L', 8],
  ['Formaggio', 'latticini', 'kg', 140, 0.5, 'NORVEGIA 500G', 14],
  ['Burro', 'latticini', 'kg', 110, 0.5, 'MEIERISMØR 500G', 24],
  ['Uova', 'latticini', 'pz', 3.5, 12, 'EGG 12STK', 10],
  ['Riso', 'pasta-riso', 'kg', 30, 1, 'JASMINRIS 1KG', 22],
  ['Pasta', 'pasta-riso', 'kg', 25, 1, 'SPAGHETTI 1KG', 14],
  ['Passata', 'dispensa', 'kg', 30, 0.5, 'PASSATA 500G', 9],
  ["Olio d'oliva", 'dispensa', 'l', 150, 0.5, 'OLIVENOLJE EV 0,5L', 40],
  ['Caffè', 'dispensa', 'kg', 280, 0.25, 'KAFFE FILTERMALT 250G', 18],
  ['Banane', 'frutta-verdura', 'kg', 28, 1, 'BANAN 1KG', 6],
  ['Mele', 'frutta-verdura', 'kg', 35, 1, 'EPLER 1KG', 9],
  ['Pomodori', 'frutta-verdura', 'kg', 60, 0.5, 'TOMATER 500G', 7],
  ['Cipolle', 'frutta-verdura', 'kg', 25, 1, 'LØK 1KG', 18],
  ['Patate', 'frutta-verdura', 'kg', 20, 2, 'POTETER 2KG', 14],
  ['Pane', 'pane-cereali', 'kg', 55, 0.75, 'GROVBRØD 750G', 4],
  ['Bibita', 'bevande', 'l', 25, 1.5, 'COCA-COLA 1,5L', 10, 3],
  ['Carta igienica', 'casa', 'pz', 9, 8, 'TOALETTPAPIR 8RL', 30],
  ['Detersivo piatti', 'casa', 'l', 60, 0.5, 'ZALO 500ML', 45],
  ['Lampadina', 'elettronica', 'pz', 49, 1, 'LED PÆRE E27', 120],
]

const DAY = 86_400_000

export async function addDemoHistory(ds: DataSource, today = new Date(), days = 120) {
  const rnd = mulberry32(42)
  const items = await Promise.all(SPECS.map((s) => ds.saveItem({ name: s[0], category_id: s[1], unit: s[2], search_terms: [], archived: false })))
  const chains = Object.keys(CHAIN_MULT)
  // Ogni catena è un po' più cara o più economica per ogni voce: vincono catene diverse per voci diverse.
  const noise = new Map<string, number>()
  items.forEach((_, i) => chains.forEach((c) => noise.set(`${i}|${c}`, 0.93 + rnd() * 0.14)))
  const priceAt = (i: number, chain: string, t: number) =>
    SPECS[i][3] * CHAIN_MULT[chain] * noise.get(`${i}|${chain}`)! * (1 - ((today.getTime() - t) / DAY) * 0.0002)
  const pickChain = () => {
    let r = rnd()
    for (const [id, w] of CHAIN_WEIGHT) if ((r -= w) < 0) return id
    return 'rema'
  }

  const last = SPECS.map(() => -Infinity)
  for (let t = today.getTime() - days * DAY; t < today.getTime() - DAY / 2; t += (1.5 + rnd() * 2.5) * DAY) {
    const chain = pickChain()
    const when = new Date(t)
    when.setHours(15 + Math.floor(rnd() * 5), Math.floor(rnd() * 60))
    const lines = SPECS.flatMap((s, i) => {
      const due = (t - last[i]) / DAY >= s[6] * (0.8 + rnd() * 0.4)
      if (!due || (last[i] === -Infinity && rnd() < 0.5)) return []
      last[i] = t
      const quantity = s[2] === 'pz' || rnd() < 0.8 ? 1 : 2
      const ppu = priceAt(i, chain, t) * (rnd() < 0.12 ? 0.8 : 1) // ogni tanto un'offerta
      const line = { raw_name: s[5], item_id: items[i].id, product_id: null, quantity, unit_size: s[4], unit: s[2], line_total: Math.round(ppu * s[4] * quantity * 10) / 10, is_pant: false }
      return s[7] ? [line, { ...line, raw_name: 'PANT', item_id: null, unit_size: null, unit: null, line_total: s[7] * quantity, is_pant: true }] : [line]
    })
    if (!lines.length) continue
    const total = Math.round(lines.reduce((sum, l) => sum + l.line_total, 0) * 10) / 10
    const pant = lines.filter((l) => l.is_pant).reduce((sum, l) => sum + l.line_total, 0)
    await ds.saveReceipt({ chain_id: chain, purchased_at: when.toISOString(), total, pant }, lines)
  }

  // Prezzi base "da API": qualche fotografia per voce e catena.
  const api: NewRow<Price>[] = []
  for (const ago of [100, 60, 25, 3]) {
    const at = today.getTime() - ago * DAY
    items.forEach((it, i) => chains.forEach((chain) => {
      const ppu = Math.round(priceAt(i, chain, at) * (0.98 + rnd() * 0.04) * 100) / 100
      api.push({ chain_id: chain, item_id: it.id, product_id: null, price: Math.round(ppu * SPECS[i][4] * 100) / 100, price_per_unit: ppu,
        source: 'api', observed_at: new Date(at).toISOString().slice(0, 10), receipt_line_id: null, ean: null, external_ref: null })
    }))
  }
  await ds.addApiPrices(api)
}
