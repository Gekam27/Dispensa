import type { SupabaseClient } from '@supabase/supabase-js'
import { BACKUP_TABLES, type BackupTables } from '../domain/backup'
import { pricesFromReceipt } from '../domain/receiptPrices'
import type { DataSource, DateRange } from './source'
import { DEFAULT_HOME_STATE, type HomeState, type MerchantRule, type MoneyCategoryRow, type Payment, type RecurringPayment, type PaymentKey, type Receipt, type ReceiptLine, type UserSettings } from './types'

/** Errore Supabase → eccezione; dati → valore. */
function ok<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

/** Postgres restituisce numeric come stringa: li riportiamo a number. */
function nums<T>(row: T, keys: string[]): T {
  const r = row as Record<string, unknown>
  for (const k of keys) if (r[k] != null) r[k] = Number(r[k])
  return row
}
const RECEIPT_NUMS = ['total', 'pant']
const LINE_NUMS = ['quantity', 'unit_size', 'line_total', 'discount', 'real_total']
const PRICE_NUMS = ['price', 'price_per_unit']
const SETTINGS_NUMS = ['monthly_budget', 'total_budget', 'weekly_budget', 'second_store_min_saving']

const PAYMENT_NUMS = ['amount_nok']

function inRange<Q extends { gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q }>(q: Q, col: string, r?: DateRange): Q {
  if (r?.from) q = q.gte(col, r.from)
  if (r?.to) q = q.lt(col, r.to)
  return q
}

export function supabaseSource(sb: SupabaseClient, cfg: { url: string; key: string } = { url: '', key: '' }): DataSource {
  return {
    kind: 'supabase',
    listChains: async () => ok(await sb.from('chains').select('*').order('sort')),
    listCategories: async () => ok(await sb.from('categories').select('*').order('sort')),

    listItems: async () => ok(await sb.from('items').select('*').order('name')),
    saveItem: async (item) => ok(await sb.from('items').upsert(item).select().single()),

    async findMapping(chainId, key) {
      const rows = ok(await sb.from('item_mappings').select('*').eq('raw_key', key)
        .or(`chain_id.eq.${chainId},chain_id.is.null`)) as { chain_id: string | null }[]
      return (rows.find((r) => r.chain_id === chainId) ?? rows[0] ?? null) as never
    },
    async saveMapping(m) {
      const existing = await this.findMapping(m.chain_id ?? '', m.raw_key)
      if (existing && existing.chain_id === m.chain_id) {
        return ok(await sb.from('item_mappings').update({ ...m, times_used: existing.times_used + 1, updated_at: new Date().toISOString() })
          .eq('id', existing.id).select().single())
      }
      return ok(await sb.from('item_mappings').insert(m).select().single())
    },

    listReceipts: async (range) =>
      (ok(await inRange(sb.from('receipts').select('*'), 'purchased_at', range).order('purchased_at', { ascending: false })) as Receipt[])
        .map((r) => nums(r, RECEIPT_NUMS)),
    async getReceipt(id) {
      const receipt = ok(await sb.from('receipts').select('*').eq('id', id).maybeSingle()) as Receipt | null
      if (!receipt) return null
      const lines = ok(await sb.from('receipt_lines').select('*').eq('receipt_id', id).order('position')) as ReceiptLine[]
      return { receipt: nums(receipt, RECEIPT_NUMS), lines: lines.map((l) => nums(l, LINE_NUMS)) }
    },
    async saveReceipt(input, lines) {
      // Id delle righe decisi qui: così i prezzi (che puntano alle righe) partono nella stessa chiamata.
      const withIds = lines.map((l) => ({ ...l, id: (l as { id?: string }).id ?? crypto.randomUUID() }))
      const prices = (input.status ?? 'confirmed') === 'confirmed'
        ? pricesFromReceipt(input, withIds.map((l) => ({ ...l, product_id: l.product_id ?? null, quantity: l.quantity ?? 1, unit_size: l.unit_size ?? null, is_pant: l.is_pant ?? false })))
        : []
      // Una sola transazione (migrazione 0006): se la rete cade a metà non si perde niente.
      const res = await sb.rpc('save_receipt', { p_receipt: input, p_lines: withIds, p_prices: prices })
      if (!res.error) return nums(res.data as Receipt, RECEIPT_NUMS)
      if (!/save_receipt|PGRST202|function/i.test(res.error.message + ((res.error as { code?: string }).code ?? ''))) throw new Error(res.error.message)
      // Migrazione 0006 non ancora eseguita: vecchio percorso in più passi.
      console.warn('save_receipt non trovata: esegui supabase/migrations/0006_salva_scontrino.sql')
      const receipt = nums(ok(await sb.from('receipts').upsert(input).select().single()) as Receipt, RECEIPT_NUMS)
      ok(await sb.from('receipt_lines').delete().eq('receipt_id', receipt.id))
      if (withIds.length) ok(await sb.from('receipt_lines').insert(withIds.map((l, i) => ({ ...l, receipt_id: receipt.id, position: i }))))
      if (receipt.status === 'confirmed' && prices.length) ok(await sb.from('prices').insert(prices))
      return receipt
    },
    async deleteReceipt(id) {
      const { data } = await sb.from('receipts').select('photo_path').eq('id', id).maybeSingle()
      ok(await sb.from('receipts').delete().eq('id', id))
      // Righe e prezzi se ne vanno in cascata; la foto nel bucket va tolta a mano.
      if (data?.photo_path) await sb.storage.from('receipts').remove([data.photo_path])
    },
    async uploadReceiptPhoto(receiptId, photo) {
      const { data: { user } } = await sb.auth.getUser()
      if (!user) throw new Error('Accesso richiesto')
      const path = `${user.id}/${receiptId}.jpg`
      ok(await sb.storage.from('receipts').upload(path, photo, { upsert: true, contentType: photo.type || 'image/jpeg' }))
      // Senza questo la foto restava orfana nel bucket: né visibile né cancellabile con lo scontrino.
      ok(await sb.from('receipts').update({ photo_path: path }).eq('id', receiptId))
      return path
    },

    listLineSpend: async (range) =>
      (ok(await inRange(sb.from('v_line_spend').select('*'), 'purchased_at', range)) as ReceiptLine[]).map((l) => nums(l, LINE_NUMS)) as never,
    async listCurrentPrices(itemId) {
      let q = sb.from('v_current_prices').select('*')
      if (itemId) q = q.eq('item_id', itemId)
      return (ok(await q) as never[]).map((p) => nums(p, PRICE_NUMS))
    },
    listPriceHistory: async (itemId) =>
      (ok(await sb.from('prices').select('*').eq('item_id', itemId).order('observed_at')) as never[]).map((p) => nums(p, PRICE_NUMS)),
    listProducts: async () => ok(await sb.from('products').select('*').order('name')),
    async listProductPrices(itemId) {
      let q = sb.from('v_product_prices').select('*')
      if (itemId) q = q.eq('item_id', itemId)
      return (ok(await q) as never[]).map((p) => nums(p, PRICE_NUMS))
    },
    async addApiPrices(prices) {
      if (prices.length) ok(await sb.from('prices').insert(prices.map((p) => ({ ...p, source: 'api' }))))
    },
    async addReceiptPrices(prices) {
      for (let i = 0; i < prices.length; i += 500) {
        const chunk = prices.slice(i, i + 500).map((p) => ({ ...p, source: 'receipt', receipt_line_id: null }))
        ok(await sb.from('prices').insert(chunk))
      }
    },

    listFlatmates: async () => ok(await sb.from('flatmates').select('*').order('name')),
    saveFlatmate: async (f) => ok(await sb.from('flatmates').upsert(f).select().single()),
    listLineShares: async () => (ok(await sb.from('line_shares').select('*')) as never[]).map((x) => nums(x, ['share'])),
    async setLineShares(lineId, shares) {
      ok(await sb.from('line_shares').delete().eq('receipt_line_id', lineId))
      if (shares.length) ok(await sb.from('line_shares').insert(shares.map((x) => ({ ...x, receipt_line_id: lineId }))))
      ok(await sb.from('receipt_lines').update({ shared: shares.length > 0 }).eq('id', lineId))
    },
    async settleFlatmate(flatmateId, at) {
      const q = sb.from('line_shares').update({ settled_at: at }).eq('flatmate_id', flatmateId)
      ok(await (at === null ? q.not('settled_at', 'is', null) : q.is('settled_at', null)))
    },

    async getSettings() {
      const row = ok(await sb.from('user_settings').select('*').maybeSingle()) as UserSettings | null
      if (row) return nums(row, SETTINGS_NUMS)
      return nums(ok(await sb.from('user_settings').insert({}).select().single()) as UserSettings, SETTINGS_NUMS)
    },
    async saveSettings(s) {
      await this.getSettings()
      return nums(ok(await sb.from('user_settings').update({ ...s, updated_at: new Date().toISOString() })
        .not('user_id', 'is', null).select().single()) as UserSettings, SETTINGS_NUMS)
    },
    listLoyalty: async () => (ok(await sb.from('loyalty_settings').select('*')) as never[]).map((l) => nums(l, ['percent'])),
    async saveLoyalty(program, percent) {
      ok(await sb.from('loyalty_settings').upsert({ program, percent }))
    },
    listPayments: async (range) =>
      (ok(await inRange(sb.from('payments').select('*'), 'paid_at', range).order('paid_at', { ascending: false })) as Payment[])
        .map((p) => nums(p, PAYMENT_NUMS)),
    addPayment: async (p) =>
      nums(ok(await sb.from('payments').insert({ status: 'ok', ...p, source: p.source === 'recurring' ? 'recurring' : 'manual' }).select().single()) as Payment, PAYMENT_NUMS),
    async addRecurringOccurrences(rows) {
      if (!rows.length) return 0
      // Stessa dedupe_key = già creato (anche se poi l'hai segnato "salta"): ON CONFLICT DO NOTHING.
      const res = ok(await sb.from('payments').upsert(rows.map((r) => ({ ...r, source: 'recurring' })), { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id'))
      return (res as unknown[] | null)?.length ?? 0
    },
    listMoneyCategories: async () =>
      (ok(await sb.from('money_categories').select('*')) as MoneyCategoryRow[]).map((c) => nums(c, ['budget'])),
    async saveMoneyCategories(rows) {
      if (rows.length) ok(await sb.from('money_categories').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'user_id,id' }))
    },
    async deleteMoneyCategory(id) {
      ok(await sb.from('money_categories').delete().eq('id', id))
    },
    listRecurring: async () =>
      (ok(await sb.from('recurring_payments').select('*').order('day_of_month')) as RecurringPayment[]).map((r) => nums(r, ['amount_nok'])),
    saveRecurring: async (r) =>
      nums(ok(await sb.from('recurring_payments').upsert(r).select().single()) as RecurringPayment, ['amount_nok']),
    async deleteRecurring(id) {
      ok(await sb.from('recurring_payments').delete().eq('id', id))
    },
    updatePayment: async (id, patch) =>
      nums(ok(await sb.from('payments').update(patch).eq('id', id).select().single()) as Payment, PAYMENT_NUMS),
    async deletePayment(id) {
      ok(await sb.from('payments').delete().eq('id', id))
    },
    listMerchantRules: async () => ok(await sb.from('merchant_rules').select('*')) as MerchantRule[],
    saveMerchantRule: async (r) =>
      ok(await sb.from('merchant_rules').upsert({ ...r, updated_at: new Date().toISOString() }, { onConflict: 'user_id,merchant_key' }).select().single()) as MerchantRule,
    createPaymentKey: async (label) => ok(await sb.rpc('create_payment_token', { p_label: label })) as string,
    listPaymentKeys: async () => ok(await sb.rpc('list_payment_tokens')) as PaymentKey[],
    async revokePaymentKey(id) {
      ok(await sb.rpc('revoke_payment_token', { p_id: id }))
    },
    async ingestPayment(body) {
      // Esattamente come il Comando Rapido: senza la sessione dell'utente (ruolo anon), solo apikey publishable.
      const res = await fetch(`${cfg.url}/rest/v1/rpc/ingest_payment`, {
        method: 'POST',
        headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error('rifiutato')
    },
    async exportAll() {
      const out: BackupTables = {}
      for (const t of BACKUP_TABLES) {
        const rows: Record<string, unknown>[] = []
        // PostgREST dà al massimo 1000 righe per volta: si va a pagine.
        for (let from = 0; ; from += 1000) {
          const page = ok(await sb.from(t).select('*').range(from, from + 999)) as Record<string, unknown>[]
          rows.push(...page)
          if (page.length < 1000) break
        }
        out[t] = rows
      }
      return out
    },
    async importAll(tables) {
      let n = 0
      for (const t of BACKUP_TABLES) {
        // user_id lo mette il database (auth.uid()): un backup si può ripristinare anche in un progetto nuovo.
        const rows = (tables[t] ?? []).map(({ user_id: _u, ...rest }) => rest)
        for (let i = 0; i < rows.length; i += 500) {
          // Regole: una per esercente, anche se l'id nel backup è diverso.
          ok(await sb.from(t).upsert(rows.slice(i, i + 500), t === 'merchant_rules' ? { onConflict: 'user_id,merchant_key' } : t === 'money_categories' ? { onConflict: 'user_id,id' } : undefined))
        }
        n += rows.length
      }
      return n
    },
    async getHomeState() {
      const row = ok(await sb.from('home_state').select('state').maybeSingle()) as { state: Partial<HomeState> } | null
      return { ...DEFAULT_HOME_STATE, ...row?.state }
    },
    async saveHomeState(patch) {
      const state = { ...(await this.getHomeState()), ...patch }
      ok(await sb.from('home_state').upsert({ state, updated_at: new Date().toISOString() }))
      return state
    },
  }
}
