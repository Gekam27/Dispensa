import { loyaltyPercent, realPrice } from '../domain/money'
import { pricesFromReceipt } from '../domain/receiptPrices'
import type { BackupTables } from '../domain/backup'
import { CATEGORIES, CHAINS } from './seed'
import type { DataSource, DateRange } from './source'
import { DEFAULT_HOME_STATE } from './types'
import type {
  CurrentPrice, Flatmate, HomeState, Item, LineShare, Product, ItemMapping, LineSpend, LoyaltySetting, Price, Receipt, ReceiptLine, UserSettings,
} from './types'

const USER = 'demo-user'
const now = () => new Date().toISOString()
const id = () => crypto.randomUUID()
const inRange = (iso: string, r?: DateRange) => (!r?.from || iso >= r.from) && (!r?.to || iso < r.to)

export interface MemoryState {
  items: Item[]
  mappings: ItemMapping[]
  receipts: Receipt[]
  lines: ReceiptLine[]
  prices: Price[]
  settings: UserSettings
  loyalty: LoyaltySetting[]
  flatmates: Flatmate[]
  shares: LineShare[]
  products: Product[]
  home: HomeState
}

export function emptyState(): MemoryState {
  return {
    items: [], mappings: [], receipts: [], lines: [], prices: [], loyalty: [], flatmates: [], shares: [], products: [], home: DEFAULT_HOME_STATE,
    settings: { user_id: USER, monthly_budget: null, total_budget: null, weekly_budget: null, second_store_min_saving: 30, pant_mode: 'subtract', updated_at: now() },
  }
}

/** Stessa logica delle tabelle e viste SQL, in memoria. Per modalità demo e test. */
export function memorySource(state: MemoryState = emptyState()): DataSource {
  const s = state
  return {
    kind: 'memory',
    listChains: async () => CHAINS,
    listCategories: async () => CATEGORIES,

    listItems: async () => [...s.items].sort((a, b) => a.name.localeCompare(b.name)),
    async saveItem(input) {
      const prev = input.id ? s.items.find((i) => i.id === input.id) : undefined
      const item: Item = { ...(prev ?? { id: id(), user_id: USER, created_at: now() }), ...input } as Item
      s.items = [...s.items.filter((i) => i.id !== item.id), item]
      return item
    },

    async findMapping(chainId, key) {
      const rows = s.mappings.filter((m) => m.raw_key === key && (m.chain_id === chainId || m.chain_id === null))
      return rows.find((m) => m.chain_id === chainId) ?? rows[0] ?? null
    },
    async saveMapping(m) {
      const prev = s.mappings.find((x) => x.raw_key === m.raw_key && x.chain_id === m.chain_id)
      const row: ItemMapping = prev
        ? { ...prev, ...m, times_used: prev.times_used + 1, updated_at: now() }
        : { id: id(), user_id: USER, times_used: 1, updated_at: now(), ...m }
      s.mappings = [...s.mappings.filter((x) => x !== prev), row]
      return row
    },

    listReceipts: async (range) =>
      s.receipts.filter((r) => inRange(r.purchased_at, range)).sort((a, b) => b.purchased_at.localeCompare(a.purchased_at)),
    async getReceipt(rid) {
      const receipt = s.receipts.find((r) => r.id === rid)
      return receipt ? { receipt, lines: s.lines.filter((l) => l.receipt_id === rid).sort((a, b) => a.position - b.position) } : null
    },
    async saveReceipt(input, lines) {
      const receipt: Receipt = {
        status: 'confirmed', photo_path: null, ocr_text: null, source: 'manual', note: null, pant: 0,
        ...(input.id ? s.receipts.find((r) => r.id === input.id) : { id: id(), user_id: USER, created_at: now() }),
        ...input,
      } as Receipt
      s.receipts = [...s.receipts.filter((r) => r.id !== receipt.id), receipt]
      const oldLineIds = new Set(s.lines.filter((l) => l.receipt_id === receipt.id).map((l) => l.id))
      s.prices = s.prices.filter((p) => !p.receipt_line_id || !oldLineIds.has(p.receipt_line_id))
      const saved: ReceiptLine[] = lines.map((l, i) => ({
        discount: 0, shared: false, ...l, id: l.id ?? id(), user_id: USER, receipt_id: receipt.id, position: i, created_at: now(),
      }))
      s.shares = s.shares.filter((x) => !oldLineIds.has(x.receipt_line_id))
      s.lines = [...s.lines.filter((l) => l.receipt_id !== receipt.id), ...saved]
      if (receipt.status === 'confirmed') {
        s.prices.push(...pricesFromReceipt(receipt, saved).map((p) => ({ ...p, id: id(), user_id: USER, created_at: now() }) as Price))
      }
      return receipt
    },
    async deleteReceipt(rid) {
      const lineIds = new Set(s.lines.filter((l) => l.receipt_id === rid).map((l) => l.id))
      s.receipts = s.receipts.filter((r) => r.id !== rid)
      s.lines = s.lines.filter((l) => l.receipt_id !== rid)
      s.shares = s.shares.filter((x) => !lineIds.has(x.receipt_line_id))
      s.prices = s.prices.filter((p) => !p.receipt_line_id || !lineIds.has(p.receipt_line_id))
    },
    uploadReceiptPhoto: async (rid) => `${USER}/${rid}.jpg`,

    async listLineSpend(range) {
      return s.lines.flatMap((l): LineSpend[] => {
        const r = s.receipts.find((x) => x.id === l.receipt_id)
        if (!r || r.status !== 'confirmed' || l.is_pant || !inRange(r.purchased_at, range)) return []
        const pct = loyaltyPercent(CHAINS.find((c) => c.id === r.chain_id), s.loyalty)
        const item = s.items.find((i) => i.id === l.item_id)
        return [{
          line_id: l.id, user_id: USER, receipt_id: r.id, chain_id: r.chain_id, purchased_at: r.purchased_at,
          item_id: l.item_id, category_id: item?.category_id ?? null, raw_name: l.raw_name, quantity: l.quantity,
          unit_size: l.unit_size, unit: l.unit, line_total: l.line_total, real_total: realPrice(l.line_total, pct), shared: l.shared,
        }]
      })
    },
    async listCurrentPrices(itemId) {
      const best = new Map<string, Price>()
      const rank = (p: Price) => `${p.source === 'receipt' ? 1 : 0}|${p.observed_at}|${p.created_at}`
      for (const p of s.prices) {
        if (itemId && p.item_id !== itemId) continue
        const k = `${p.item_id}|${p.chain_id}`
        const cur = best.get(k)
        if (!cur || rank(p) > rank(cur)) best.set(k, p)
      }
      return [...best.values()].map(({ user_id, item_id, chain_id, product_id, price, price_per_unit, source, observed_at }): CurrentPrice =>
        ({ user_id, item_id, chain_id, product_id, price, price_per_unit, source, observed_at }))
    },
    listPriceHistory: async (itemId) => s.prices.filter((p) => p.item_id === itemId).sort((a, b) => a.observed_at.localeCompare(b.observed_at)),
    listProducts: async () => [...s.products].sort((a, b) => a.name.localeCompare(b.name)),
    async listProductPrices(itemId) {
      const best = new Map<string, Price>()
      const rank = (p: Price) => `${p.source === 'receipt' ? 1 : 0}|${p.observed_at}|${p.created_at}`
      for (const p of s.prices) {
        if (!p.product_id || (itemId && p.item_id !== itemId)) continue
        const k = `${p.product_id}|${p.chain_id}`
        const cur = best.get(k)
        if (!cur || rank(p) > rank(cur)) best.set(k, p)
      }
      return [...best.values()].map(({ user_id, item_id, chain_id, product_id, price, price_per_unit, source, observed_at }) =>
        ({ user_id, item_id, chain_id, product_id: product_id!, price, price_per_unit, source, observed_at }))
    },
    async addApiPrices(prices) {
      s.prices.push(...prices.map((p) => ({ ...p, source: 'api' as const, id: id(), user_id: USER, created_at: now() })))
    },
    async addReceiptPrices(prices) {
      s.prices.push(...prices.map((p) => ({ ...p, source: 'receipt' as const, receipt_line_id: null, id: id(), user_id: USER, created_at: now() })))
    },

    listFlatmates: async () => [...s.flatmates].sort((a, b) => a.name.localeCompare(b.name)),
    async saveFlatmate(f) {
      const prev = f.id ? s.flatmates.find((x) => x.id === f.id) : undefined
      const row: Flatmate = { ...(prev ?? { id: id(), user_id: USER, archived: false }), ...f } as Flatmate
      s.flatmates = [...s.flatmates.filter((x) => x.id !== row.id), row]
      return row
    },
    listLineShares: async () => s.shares,
    async setLineShares(lineId, shares) {
      s.shares = [
        ...s.shares.filter((x) => x.receipt_line_id !== lineId),
        ...shares.map((x) => ({ ...x, receipt_line_id: lineId, user_id: USER, settled_at: null })),
      ]
      s.lines = s.lines.map((l) => (l.id === lineId ? { ...l, shared: shares.length > 0 } : l))
    },
    async settleFlatmate(flatmateId, at) {
      s.shares = s.shares.map((x) => (x.flatmate_id === flatmateId && (at === null ? x.settled_at !== null : x.settled_at === null) ? { ...x, settled_at: at } : x))
    },

    getSettings: async () => s.settings,
    async saveSettings(patch) {
      s.settings = { ...s.settings, ...patch, updated_at: now() }
      return s.settings
    },
    listLoyalty: async () => s.loyalty,
    async saveLoyalty(program, percent) {
      s.loyalty = [...s.loyalty.filter((l) => l.program !== program), { user_id: USER, program, percent }]
    },
    exportAll: async () => structuredClone({
      items: s.items, products: s.products, item_mappings: s.mappings, receipts: s.receipts, receipt_lines: s.lines,
      prices: s.prices, flatmates: s.flatmates, line_shares: s.shares, user_settings: [s.settings], loyalty_settings: s.loyalty,
      home_state: [{ user_id: USER, state: s.home }],
    }) as unknown as BackupTables,
    async importAll(t) {
      let n = 0
      const merge = <T,>(cur: T[], rows: unknown[] | undefined, key: (x: T) => string): T[] => {
        if (!rows?.length) return cur
        n += rows.length
        const m = new Map(cur.map((x) => [key(x), x]))
        for (const r of rows as T[]) m.set(key(r), { ...r, user_id: USER })
        return [...m.values()]
      }
      const byId = (x: { id: string }) => x.id
      s.items = merge(s.items, t.items, byId)
      s.products = merge(s.products, t.products, byId)
      s.mappings = merge(s.mappings, t.item_mappings, byId)
      s.receipts = merge(s.receipts, t.receipts, byId)
      s.lines = merge(s.lines, t.receipt_lines, byId)
      s.prices = merge(s.prices, t.prices, byId)
      s.flatmates = merge(s.flatmates, t.flatmates, byId)
      s.shares = merge(s.shares, t.line_shares, (x) => x.receipt_line_id + x.flatmate_id)
      s.loyalty = merge(s.loyalty, t.loyalty_settings, (x) => x.program)
      const home = t.home_state?.[0] as { state?: Partial<HomeState> } | undefined
      if (home?.state) { s.home = { ...s.home, ...home.state }; n++ }
      if (t.user_settings?.[0]) { s.settings = { ...(t.user_settings[0] as unknown as UserSettings), user_id: USER }; n++ }
      return n
    },
    getHomeState: async () => s.home,
    async saveHomeState(patch) {
      s.home = { ...s.home, ...patch }
      return s.home
    },
  }
}
