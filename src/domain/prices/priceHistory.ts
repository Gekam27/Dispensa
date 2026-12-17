// Resoconto prezzi dai vecchi scontrini (markdown con una tabella per negozio, come
// src/domain/prices/fixtures/resoconto-esempio.md) → prezzi "veri" (fonte 'receipt') e abbinamenti
// riga → voce, così i prezzi base partono dai prezzi pagati davvero e
// la scansione riconosce subito i nomi già visti sugli scontrini.

import type { DataSource } from '../../data/source'
import type { Item, NewRow, Price, Unit } from '../../data/types'
import { detectChain, UNKNOWN_CHAIN } from '../../modules/receipts/engine/chains.ts'
import { mappingKey } from '../../modules/receipts/engine/mapping.ts'
import { CHAINS } from '../../data/seed.ts'
import { round2 } from '../money.ts'

/** 'pz' = al pezzo di una voce a pezzi (file esportati da Dispensa e prezzi base). */
export type Basis = 'kg' | 'l' | 'uovo' | 'conf' | 'pz'

export interface ReportRow {
  store: string
  /** Catena dell'app, o 'unknown' (IKEA, Rusta… non sono catene in Dispensa). */
  chainId: string
  /** Tipo di prodotto del resoconto ("Petto di pollo"). */
  product: string
  /** Nome com'è sullo scontrino. */
  rawName: string
  /** Prezzo pieno nell'unità di `basis`. */
  price: number
  basis: Basis
  /** Contenuto della confezione, se noto: quantità + unità (g, kg, ml, l, pz, uova). */
  pack: { qty: number; unit: string; price: number } | null
  /** Venduto a peso. */
  loose: boolean
  /** AAAA-MM-GG (con solo il mese, "11/2026", è il primo del mese). */
  date: string
  /** Categoria della voce scritta nelle note ("categoria: latticini"): la riga è già una voce di Dispensa. */
  category: string | null
  /** Prezzo pieno forse già ribassato (asterisco nel resoconto). */
  doubtful: boolean
  note: string
}

/** Intestazione delle tabelle del resoconto (e dei file esportati). */
export const PRICE_EXPORT_COLUMNS = '| Prodotto | Nome sullo scontrino | Prezzo | Confezione | Visto il | Note |\n|---|---|---|---|---|---|'

export interface Report {
  year: number
  rows: ReportRow[]
}

const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))

/** Legge il resoconto. Le tabelle "Confronto tra negozi" vengono saltate: sono un riassunto. */
export function parsePriceReport(md: string, fallbackYear = new Date().getFullYear()): Report {
  const year = Number(md.match(/\b(20\d\d)\b/)?.[1] ?? fallbackYear)
  const rows: ReportRow[] = []
  let store: string | null = null
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/)
    if (h) {
      store = /confronto/i.test(h[1]) ? null : h[1]
      continue
    }
    if (!store || !line.startsWith('|')) continue
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length < 5 || /^-+$/.test(cells[0]) || cells[0] === 'Prodotto') continue
    const [product, rawName, priceCell, packCell, dateCell, note = ''] = cells
    const pm = priceCell.match(/([\d\s.]*\d(?:,\d+)?)\s*kr\/(kg|l|uovo|conf|pz)\b/i)
    const date = parseDate(dateCell, year)
    if (!pm || !date) continue
    const price = num(pm[1])
    if (!Number.isFinite(price) || price <= 0) continue
    const km = packCell.match(/^([\d.,]+)\s*(g|kg|ml|l|pz|uova)\s+a\s+([\d\s.]*\d(?:,\d+)?)\s*kr/i)
    rows.push({
      store,
      chainId: chainFromHeading(store),
      product,
      rawName,
      price,
      basis: pm[2].toLowerCase() as Basis,
      pack: km ? { qty: num(km[1]), unit: km[2].toLowerCase(), price: num(km[3]) } : null,
      loose: /sfuso/i.test(packCell),
      date,
      category: note.match(/categoria:\s*([\w-]+)/i)?.[1].toLowerCase() ?? null,
      doubtful: /forse prezzo già ribassato/i.test(note) || /\*\s*$/.test(rawName),
      note,
    })
  }
  return { year, rows }
}

/** Catena dal titolo della tabella: come sullo scontrino, o il nome esatto della catena (Oda, Altro). */
export function chainFromHeading(store: string): string {
  const found = detectChain(store)
  if (found !== UNKNOWN_CHAIN) return found
  const s = store.trim().toLowerCase()
  return CHAINS.find((c) => c.name.toLowerCase() === s || c.id === s)?.id ?? UNKNOWN_CHAIN
}

/** "03/11/2026" e "03/11" (anno del resoconto) → giorno; "11/2026" → primo del mese. */
function parseDate(cell: string, year: number): string | null {
  const pad = (s: string) => s.padStart(2, '0')
  const full = cell.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/)
  if (full) return `${full[3]}-${pad(full[2])}-${pad(full[1])}`
  const month = cell.match(/\b(\d{1,2})\/(20\d\d)\b/)
  if (month) return `${month[2]}-${pad(month[1])}-01`
  const day = cell.match(/\b(\d{1,2})\/(\d{1,2})\b/)
  return day ? `${year}-${pad(day[2])}-${pad(day[1])}` : null
}

export interface Voce {
  name: string
  category_id: string
  unit: Unit
  /** Solo voci a pezzi: il prezzo è per pezzo (uovo, avocado), non per confezione. */
  perPiece?: boolean
}

const v = (name: string, category_id: string, unit: Unit, perPiece = false): Voce => ({ name, category_id, unit, perPiece })

/**
 * Tipo del resoconto → voce dell'app. Dove il dizionario dello scontrino (engine/mapping.ts) ha
 * già la voce, si usa quel nome, così i prezzi finiscono sulle voci che la scansione crea.
 */
export const REPORT_VOCI: Record<string, Voce> = {
  'Ananas': v('Ananas', 'frutta-verdura', 'kg'),
  'Arredo casa': v('Arredo casa', 'casa', 'pz'),
  'Attrezzi casa': v('Attrezzi casa', 'elettronica', 'pz'),
  'Avena': v('Cereali', 'pane-cereali', 'kg'),
  'Avocado': v('Avocado', 'frutta-verdura', 'pz', true),
  'Bacon': v('Bacon', 'carne', 'kg'),
  'Banane': v('Banane', 'frutta-verdura', 'kg'),
  'Barrette': v('Barrette', 'snack', 'kg'),
  'Bastoncini di pesce': v('Pesce', 'pesce', 'kg'),
  'Bevanda di avena': v('Latte vegetale', 'latticini', 'l'),
  'Bevande al caffè e cioccolato': v('Bevande al caffè e cioccolato', 'bevande', 'pz'),
  'Bevande proteiche': v('Bevande proteiche', 'bevande', 'l'),
  'Bibite': v('Bibite', 'bevande', 'l'),
  'Braciole di maiale': v('Maiale', 'carne', 'kg'),
  'Broccoli': v('Broccoli', 'frutta-verdura', 'kg'),
  'Burger': v('Burger', 'carne', 'kg'),
  'Burro': v('Burro', 'latticini', 'kg'),
  'Burro di arachidi': v('Burro di arachidi', 'dispensa', 'kg'),
  'Candele': v('Candele', 'casa', 'pz'),
  'Carote': v('Carote', 'frutta-verdura', 'kg'),
  'Carta cucina e tovaglioli': v('Scottex', 'casa', 'pz'),
  'Carta forno': v('Carta forno', 'casa', 'pz'),
  'Carta igienica': v('Carta igienica', 'casa', 'pz'),
  'Cavoletti di Bruxelles': v('Cavolo', 'frutta-verdura', 'kg'),
  'Cavolfiore': v('Cavolo', 'frutta-verdura', 'kg'),
  'Ciambelle': v('Dolci', 'snack', 'pz'),
  'Cioccolato': v('Cioccolato', 'snack', 'kg'),
  'Cipolla rossa': v('Cipolle', 'frutta-verdura', 'kg'),
  'Coleslaw': v('Coleslaw', 'frutta-verdura', 'pz'),
  'Concentrato di pomodoro': v('Concentrato di pomodoro', 'dispensa', 'kg'),
  'Cosmetici': v('Cosmetici', 'igiene', 'pz'),
  'Couscous': v('Couscous', 'pasta-riso', 'kg'),
  'Crema di nocciole e cioccolato': v('Crema di nocciole', 'dispensa', 'kg'),
  'Detersivo bucato': v('Detersivo bucato', 'casa', 'l'),
  'Detersivo piatti': v('Detersivo piatti', 'casa', 'l'),
  'Dolci vari': v('Dolci', 'snack', 'pz'),
  'Energy drink': v('Energy drink', 'bevande', 'l'),
  'Fagioli al pomodoro': v('Fagioli al pomodoro', 'pasta-riso', 'kg'),
  'Fagioli rossi': v('Fagioli', 'pasta-riso', 'kg'),
  'Fagiolini': v('Fagiolini', 'frutta-verdura', 'kg'),
  'Farina': v('Farina', 'dispensa', 'kg'),
  'Fazzoletti': v('Fazzoletti', 'igiene', 'pz'),
  'Formaggio': v('Formaggio', 'latticini', 'kg'),
  'Fragole surgelate': v('Frutti di bosco', 'frutta-verdura', 'kg'),
  'Gallette di riso': v('Gallette di riso', 'pane-cereali', 'kg'),
  'Gnocchi': v('Gnocchi', 'pasta-riso', 'kg'),
  'Gomme da masticare': v('Gomme da masticare', 'snack', 'pz'),
  'Grigliata di maiale': v('Maiale', 'carne', 'kg'),
  'Insalata': v('Insalata', 'frutta-verdura', 'pz'),
  'Kit messicano': v('Kit messicano', 'dispensa', 'pz'),
  'Latte': v('Latte', 'latticini', 'l'),
  'Lievito': v('Lievito', 'dispensa', 'kg'),
  'Macinato': v('Macinato', 'carne', 'kg'),
  'Macinato di pollo': v('Macinato di pollo', 'carne', 'kg'),
  'Maionese': v('Maionese', 'dispensa', 'kg'),
  'Mais in scatola': v('Mais', 'surgelati', 'kg'),
  'Marmellata': v('Marmellata', 'dispensa', 'kg'),
  'Melone': v('Melone', 'frutta-verdura', 'kg'),
  'Merluzzo (torsk)': v('Merluzzo', 'pesce', 'kg'),
  'Merluzzo nero (sei)': v('Merluzzo', 'pesce', 'kg'),
  'Miele': v('Miele', 'dispensa', 'kg'),
  'Mirtilli': v('Frutti di bosco', 'frutta-verdura', 'kg'),
  'Mix broccoli surgelato': v('Verdure surgelate', 'surgelati', 'kg'),
  'Muesli e cereali': v('Cereali', 'pane-cereali', 'kg'),
  'Noodles': v('Noodles', 'pasta-riso', 'kg'),
  'Olio di colza': v('Olio', 'dispensa', 'l'),
  'Pane': v('Pane', 'pane-cereali', 'pz'),
  'Passata e pelati': v('Pomodori pelati', 'dispensa', 'kg'),
  'Pasta': v('Pasta', 'pasta-riso', 'kg'),
  'Patate': v('Patate', 'frutta-verdura', 'kg'),
  'Patate dolci': v('Patate dolci', 'frutta-verdura', 'kg'),
  'Patatine e nachos': v('Patatine', 'snack', 'kg'),
  'Paté di fegato': v('Paté di fegato', 'carne', 'kg'),
  'Peperoni': v('Peperoni', 'frutta-verdura', 'kg'),
  'Pesto': v('Pesto', 'dispensa', 'kg'),
  'Petto di pollo': v('Pollo', 'carne', 'kg'),
  'Piselli': v('Piselli', 'surgelati', 'kg'),
  'Pizza surgelata': v('Pizza surgelata', 'surgelati', 'pz'),
  'Polpette di carne': v('Polpette', 'carne', 'kg'),
  'Polpette di pesce': v('Pesce', 'pesce', 'kg'),
  'Polpettine tapas': v('Polpette', 'carne', 'kg'),
  'Pomodorini': v('Pomodori', 'frutta-verdura', 'kg'),
  'Popcorn': v('Popcorn', 'snack', 'pz'),
  'Porridge di frutta': v('Porridge', 'pane-cereali', 'pz'),
  'Pulizia bagno e scarichi': v('Pulizia bagno', 'casa', 'pz'),
  'Riso': v('Riso', 'pasta-riso', 'kg'),
  'Rutabaga': v('Rutabaga', 'frutta-verdura', 'kg'),
  'Sacchetti e contenitori': v('Sacchetti e contenitori', 'casa', 'pz'),
  'Salmone': v('Salmone', 'pesce', 'kg'),
  'Salsa chili e sriracha': v('Salsa piccante', 'dispensa', 'pz'),
  'Salsa di soia': v('Salsa di soia', 'dispensa', 'l'),
  'Salsa per nachos': v('Salsa per nachos', 'dispensa', 'pz'),
  'Salumi': v('Salumi', 'carne', 'kg'),
  'Salviette e cotone': v('Salviette e cotone', 'igiene', 'pz'),
  'Sandwich pronto': v('Sandwich pronto', 'altro', 'pz'),
  'Sapone e bagnoschiuma': v('Sapone', 'igiene', 'l'),
  'Semi di chia': v('Semi di chia', 'dispensa', 'kg'),
  'Sgombro in scatola': v('Sgombro', 'pesce', 'pz'),
  'Spezie': v('Spezie', 'dispensa', 'pz'),
  'Spinaci': v('Spinaci', 'frutta-verdura', 'kg'),
  'Succhi di frutta': v('Succo', 'bevande', 'l'),
  'Succo di limone': v('Succo di limone', 'dispensa', 'l'),
  'Sugo pronto': v('Sugo pronto', 'dispensa', 'kg'),
  'Tonno in scatola': v('Tonno', 'pesce', 'kg'),
  'Torte': v('Torte', 'snack', 'pz'),
  'Tortillas e piadine': v('Tortilla', 'pane-cereali', 'pz'),
  'Uova': v('Uova', 'latticini', 'pz', true),
  'Uva': v('Uva', 'frutta-verdura', 'kg'),
  'Verdure miste wok': v('Verdure surgelate', 'surgelati', 'kg'),
  'Yogurt': v('Yogurt', 'latticini', 'kg'),
  'Yogurt greco': v('Yogurt greco', 'latticini', 'kg'),
  'Zucchero': v('Zucchero', 'dispensa', 'kg'),
  'Zuppe e piatti in busta': v('Piatti pronti', 'altro', 'pz'),
}

/** Eccezioni per nome sullo scontrino, quando il tipo del resoconto è troppo largo. */
const RAW_OVERRIDES: [RegExp, Voce][] = [
  [/OPPVASKTABLETTER/i, v('Pastiglie lavastoviglie', 'casa', 'pz')],
  [/\bSKINKE\b/i, v('Prosciutto', 'carne', 'kg')],
  [/PØLSE/i, v('Salsiccia', 'carne', 'kg')],
]

export function voceFor(row: Pick<ReportRow, 'product' | 'rawName'> & Partial<Pick<ReportRow, 'category' | 'basis'>>): Voce {
  // Righe esportate da Dispensa: il prodotto è già la voce, con la sua categoria e unità.
  if (row.category) {
    const unit: Unit = row.basis === 'kg' || row.basis === 'l' ? row.basis : 'pz'
    return v(row.product, row.category, unit)
  }
  const o = RAW_OVERRIDES.find(([re]) => re.test(row.rawName))
  if (o) return o[1]
  return REPORT_VOCI[row.product] ?? v(row.product, 'altro', 'pz')
}

/** Contenuto della confezione nell'unità della voce (0.4 kg, 1.75 l, 6 pz). null se non si sa. */
export function packSize(row: Pick<ReportRow, 'pack'>, unit: Unit): number | null {
  if (!row.pack) return null
  const f: Record<Unit, Record<string, number>> = {
    kg: { kg: 1, g: 0.001 },
    l: { l: 1, ml: 0.001 },
    pz: { pz: 1, uova: 1 },
  }
  const k = f[unit][row.pack.unit]
  return k ? Math.round(row.pack.qty * k * 1000) / 1000 : null
}

/**
 * Prezzo confrontabile nell'unità della voce, o null quando non si può dire senza inventare:
 * - voce a kg/l: serve un prezzo al kg/l (o una confezione con peso);
 * - voce a pezzi "per pezzo" (uova, avocado): serve il numero di pezzi;
 * - altre voci a pezzi: prezzo della confezione.
 * Le righe con prezzo forse già ribassato (*) non entrano: abbasserebbero la base.
 */
export function comparablePrice(row: ReportRow, voce: Voce): { price: number; perUnit: number } | null {
  if (row.doubtful) return null
  if (row.basis === 'pz') return voce.unit === 'pz' ? { price: row.pack?.price ?? row.price, perUnit: row.price } : null
  const packPrice = row.pack?.price ?? (row.basis === 'conf' ? row.price : null)
  if (voce.unit === 'kg' || voce.unit === 'l') {
    if (row.basis === voce.unit) return { price: packPrice ?? row.price, perUnit: row.price }
    return null
  }
  if (voce.perPiece) {
    if (row.basis === 'uovo') return { price: packPrice ?? row.price, perUnit: row.price }
    const n = packSize(row, 'pz')
    return packPrice != null && n ? { price: packPrice, perUnit: round2(packPrice / n) } : null
  }
  return packPrice != null ? { price: packPrice, perUnit: packPrice } : null
}

export interface PlannedRow {
  row: ReportRow
  voce: Voce
  price: { price: number; perUnit: number } | null
  unitSize: number | null
}

export interface ImportPlan {
  rows: PlannedRow[]
  /** Negozi che non sono catene dell'app: le loro righe non entrano. */
  skippedStores: string[]
}

export function planPriceImport(report: Report, knownChains: Set<string>): ImportPlan {
  const skipped = new Set<string>()
  const rows: PlannedRow[] = []
  for (const row of report.rows) {
    if (row.chainId === UNKNOWN_CHAIN || !knownChains.has(row.chainId)) {
      skipped.add(row.store)
      continue
    }
    const voce = voceFor(row)
    rows.push({ row, voce, price: comparablePrice(row, voce), unitSize: packSize(row, voce.unit) })
  }
  return { rows, skippedStores: [...skipped] }
}

export interface ImportResult {
  prices: number
  /** Prezzi già presenti (stessa voce, catena, giorno e prezzo): saltati. */
  duplicates: number
  newVoci: string[]
  mappings: number
  /** Righe senza prezzo confrontabile (peso non indicato) o più care di un'altra dello stesso giorno: solo abbinamento. */
  withoutPrice: number
}

/**
 * Scrive il piano: crea le voci mancanti, aggiunge i prezzi (fonte 'receipt', con la data dello
 * scontrino) e ricorda nome-sullo-scontrino → voce per catena. Si può rilanciare: salta i doppioni.
 */
export async function importPriceHistory(ds: DataSource, plan: ImportPlan): Promise<ImportResult> {
  const items = await ds.listItems()
  const byName = new Map<string, Item>()
  for (const i of items) if (!i.archived || !byName.has(i.name.toLowerCase())) byName.set(i.name.toLowerCase(), i)
  const newVoci: string[] = []

  async function itemFor(voce: Voce): Promise<Item> {
    const key = voce.name.toLowerCase()
    const found = byName.get(key)
    if (found) return found.archived ? (await ds.saveItem({ ...found, archived: false })) : found
    const item = await ds.saveItem({ name: voce.name, category_id: voce.category_id, unit: voce.unit, search_terms: [], archived: false })
    byName.set(key, item)
    newVoci.push(voce.name)
    return item
  }

  const history = new Map<string, Set<string>>()
  async function seen(itemId: string): Promise<Set<string>> {
    let s = history.get(itemId)
    if (!s) {
      const rows = await ds.listPriceHistory(itemId)
      s = new Set(rows.filter((p) => p.source === 'receipt').map((p) => `${p.chain_id}|${p.observed_at}|${round2(p.price_per_unit)}`))
      history.set(itemId, s)
    }
    return s
  }

  // Stesso giorno, stessa voce e catena (es. quattro paste da Bunnpris il 26/09): resta solo la più
  // economica, così il prezzo corrente non dipende dall'ordine delle righe.
  const cheapest = new Map<string, number>()
  for (const { row, voce, price } of plan.rows) {
    if (!price) continue
    const k = `${voce.name.toLowerCase()}|${row.chainId}|${row.date}`
    cheapest.set(k, Math.min(cheapest.get(k) ?? Infinity, price.perUnit))
  }

  const toAdd: NewRow<Price>[] = []
  let duplicates = 0, mappings = 0, withoutPrice = 0
  for (const { row, voce, price, unitSize } of plan.rows) {
    const item = await itemFor(voce)
    // Abbinamenti: la riga ha la sua unità (quella della voce esistente, che può essere diversa).
    const size = item.unit === voce.unit ? unitSize : packSize(row, item.unit)
    const key = row.rawName ? mappingKey(row.rawName) : ''
    const prev = key ? await ds.findMapping(row.chainId, key) : null
    if (key && (!prev || prev.chain_id !== row.chainId)) {
      await ds.saveMapping({ chain_id: row.chainId, raw_key: key, item_id: item.id, product_id: null, unit_size: size, unit: size ? item.unit : null })
      mappings++
    }
    const p = item.unit === voce.unit ? price : comparablePrice(row, { ...voce, unit: item.unit })
    if (!p) { withoutPrice++; continue }
    if (item.unit === voce.unit && p.perUnit > (cheapest.get(`${voce.name.toLowerCase()}|${row.chainId}|${row.date}`) ?? Infinity)) { withoutPrice++; continue }
    const s = await seen(item.id)
    const k = `${row.chainId}|${row.date}|${round2(p.perUnit)}`
    if (s.has(k)) { duplicates++; continue }
    s.add(k)
    toAdd.push({
      chain_id: row.chainId, item_id: item.id, product_id: null, price: round2(p.price), price_per_unit: round2(p.perUnit),
      source: 'receipt', observed_at: row.date, receipt_line_id: null, ean: null, external_ref: null,
    })
  }
  await ds.addReceiptPrices(toAdd)
  return { prices: toAdd.length, duplicates, newVoci, mappings, withoutPrice }
}
