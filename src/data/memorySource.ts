import { loyaltyPercent, realPrice } from '../domain/money'
import { cleanIngest, MAX_KEYS, minuteKey, RATE_PER_DAY, RATE_PER_HOUR } from '../domain/money/ingest'
import { pricesFromReceipt } from '../domain/receiptPrices'
import type { BackupTables } from '../domain/backup'
import { CATEGORIES, CHAINS } from './seed'
import type { DataSource, DateRange } from './source'
import { DEFAULT_HOME_STATE } from './types'
import type {
  CurrentPrice, Flatmate, HomeState, Item, LineShare, MerchantRule, Payment, PaymentKey, Product, ItemMapping, LineSpend, LoyaltySetting, Price,
  MoneyCategoryRow, Receipt, ReceiptLine, RecurringPayment, UserSettings,
} from './types'

const USER = 'demo-user'
const now = () => new Date().toISOString()
const id = () => crypto.randomUUID()
const inRange = (iso: string, r?: DateRange) => (!r?.from || iso >= r.from) && (!r?.to || iso < r.to)

/** sha256 esadecimale (come sha256() del database): le chiavi in memoria non restano mai in chiaro. */
async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const randomHex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Chiave di un dispositivo in memoria: come private.payment_tokens, solo l'impronta. */
export interface MemoryKey extends PaymentKey { hash: string }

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
  payments: Payment[]
  rules: MerchantRule[]
  keys: MemoryKey[]
  categories: MoneyCategoryRow[]
  recurring: RecurringPayment[]
}

export function emptyState(): MemoryState {
  return {
    items: [], mappings: [], receipts: [], lines: [], prices: [], loyalty: [], flatmates: [], shares: [], products: [], home: DEFAULT_HOME_STATE,
    payments: [], rules: [], keys: [], categories: [], recurring: [],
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
    listPayments: async (range) => s.payments.filter((p) => inRange(p.paid_at, range)).sort((a, b) => b.paid_at.localeCompare(a.paid_at)),
    async addPayment(input) {
      const row: Payment = {
        id: id(), user_id: USER, amount_raw: null, card: null, category: null, chain_id: null, status: 'ok', flag: null, note: null,
        receipt_id: null, token_id: null, dedupe_key: null, created_at: now(), kind: 'expense', ...input, source: input.source === 'recurring' ? 'recurring' : 'manual',
      }
      if (row.dedupe_key && s.payments.some((p) => p.dedupe_key === row.dedupe_key)) throw new Error('duplicate key value violates unique constraint')
      s.payments = [...s.payments, row]
      return row
    },
    async addRecurringOccurrences(rows) {
      let n = 0
      for (const r of rows) {
        if (s.payments.some((p) => p.dedupe_key === r.dedupe_key)) continue
        await this.addPayment({ ...r, source: 'recurring' })
        n++
      }
      return n
    },
    listMoneyCategories: async () => s.categories,
    async saveMoneyCategories(rows) {
      for (const r of rows) {
        const prev = s.categories.find((c) => c.id === r.id)
        const row: MoneyCategoryRow = {
          ...(prev ?? { user_id: USER, kind: 'expense', budget: null, position: 100, hidden: false, custom: false }), ...r, updated_at: now(),
        }
        s.categories = [...s.categories.filter((c) => c !== prev), row]
      }
    },
    async deleteMoneyCategory(cid) {
      s.categories = s.categories.filter((c) => c.id !== cid)
    },
    listRecurring: async () => [...s.recurring].sort((a, b) => a.day_of_month - b.day_of_month),
    async saveRecurring(r) {
      const prev = r.id ? s.recurring.find((x) => x.id === r.id) : undefined
      const d = new Date()
      const row: RecurringPayment = {
        ...(prev ?? { id: id(), user_id: USER, active: true, created_at: now(), starts_on: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }),
        ...r,
      } as RecurringPayment
      s.recurring = [...s.recurring.filter((x) => x !== prev), row]
      return row
    },
    async deleteRecurring(rid) {
      s.recurring = s.recurring.filter((x) => x.id !== rid)
    },
    async updatePayment(pid, patch) {
      const prev = s.payments.find((p) => p.id === pid)
      if (!prev) throw new Error('Pagamento non trovato')
      if (patch.receipt_id && s.payments.some((p) => p.id !== pid && p.receipt_id === patch.receipt_id)) {
        throw new Error('Scontrino già abbinato a un altro pagamento')
      }
      const row = { ...prev, ...patch }
      s.payments = s.payments.map((p) => (p.id === pid ? row : p))
      return row
    },
    async deletePayment(pid) {
      s.payments = s.payments.filter((p) => p.id !== pid)
    },
    listMerchantRules: async () => s.rules,
    async saveMerchantRule(r) {
      const prev = s.rules.find((x) => x.merchant_key === r.merchant_key)
      const row: MerchantRule = { ...(prev ?? { id: id(), user_id: USER }), ...r, updated_at: now() }
      s.rules = [...s.rules.filter((x) => x !== prev), row]
      return row
    },
    async createPaymentKey(label) {
      if (s.keys.filter((k) => !k.revoked_at).length >= MAX_KEYS) throw new Error("Hai già 3 chiavi attive: revocane una prima di crearne un'altra.")
      const token = 'dsp_' + randomHex(32)
      s.keys = [...s.keys, { id: id(), label: label.trim().slice(0, 40) || 'iPhone', created_at: now(), last_used_at: null, revoked_at: null, hash: await sha256hex(token) }]
      return token
    },
    listPaymentKeys: async () => [...s.keys]
      .sort((a, b) => Number(!!a.revoked_at) - Number(!!b.revoked_at) || b.created_at.localeCompare(a.created_at))
      .map(({ hash: _h, ...k }) => k),
    async revokePaymentKey(kid) {
      s.keys = s.keys.map((k) => (k.id === kid && !k.revoked_at ? { ...k, revoked_at: now() } : k))
    },
    async ingestPayment(body) {
      // Stesse regole di public.ingest_payment: un solo errore generico per ogni rifiuto.
      const rejected = () => new Error('rifiutato')
      const at = new Date()
      const c = cleanIngest(body, at)
      if (!c) throw rejected()
      const hash = await sha256hex(body.chiave)
      const key = s.keys.find((k) => k.hash === hash && !k.revoked_at)
      if (!key) throw rejected()
      const mine = s.payments.filter((p) => p.token_id === key.id)
      const since = (ms: number) => mine.filter((p) => Date.parse(p.created_at) > at.getTime() - ms).length
      if (since(3_600_000) >= RATE_PER_HOUR || since(86_400_000) >= RATE_PER_DAY) throw rejected()
      const dedupe = await sha256hex(`${body.chiave}|${c.amountRaw ?? ''}|${c.merchant}|${minuteKey(c.at)}`)
      if (s.payments.some((p) => p.dedupe_key === dedupe)) return
      const twin = s.payments.some((p) => p.amount_raw === c.amountRaw && p.merchant === c.merchant
        && Math.abs(Date.parse(p.paid_at) - c.at.getTime()) <= 120_000)
      s.payments = [...s.payments, {
        id: id(), user_id: USER, source: 'auto', amount_raw: c.amountRaw, amount_nok: c.amountNok, merchant: c.merchant, card: c.card,
        paid_at: c.at.toISOString(), category: null, chain_id: null, kind: 'expense',
        status: c.amountNok == null || twin ? 'review' : 'new', flag: c.amountNok == null ? 'amount' : twin ? 'duplicate' : null,
        note: null, receipt_id: null, token_id: key.id, dedupe_key: dedupe, created_at: at.toISOString(),
      }]
      s.keys = s.keys.map((k) => (k.id === key.id ? { ...k, last_used_at: at.toISOString() } : k))
    },

    exportAll: async () => structuredClone({
      items: s.items, products: s.products, item_mappings: s.mappings, receipts: s.receipts, receipt_lines: s.lines,
      prices: s.prices, flatmates: s.flatmates, line_shares: s.shares, user_settings: [s.settings], loyalty_settings: s.loyalty,
      home_state: [{ user_id: USER, state: s.home }],
      // Le chiavi dei dispositivi mai nel backup.
      payments: s.payments, merchant_rules: s.rules, money_categories: s.categories, recurring_payments: s.recurring,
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
      s.payments = merge(s.payments, t.payments, byId)
      s.rules = merge(s.rules, t.merchant_rules, (x) => x.merchant_key)
      s.categories = merge(s.categories, t.money_categories, (x) => x.id)
      s.recurring = merge(s.recurring, t.recurring_payments, byId)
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
