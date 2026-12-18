// Tipi delle tabelle Supabase. Specchio di supabase/migrations: se cambi una colonna lì, cambiala qui.
import type { Valute } from '../domain/currency.ts'
export type Unit = 'kg' | 'l' | 'pz'
export type PriceSource = 'api' | 'receipt'
export type LoyaltyProgram = 'trumf' | 'ae' | 'coop'

export interface Chain {
  id: string // slug: 'rema', 'kiwi', ...
  name: string
  color: string
  loyalty_program: LoyaltyProgram | null
  kassal_code: string | null
  sort: number
}

export interface Category {
  id: string
  name: string
  sort: number
}

/** Voce generica ("macinato", "riso"): l'unità di confronto tra catene. */
export interface Item {
  id: string
  user_id: string
  name: string
  category_id: string | null
  unit: Unit
  search_terms: string[]
  archived: boolean
  created_at: string
}

export interface Product {
  id: string
  user_id: string
  item_id: string
  name: string
  brand: string | null
  ean: string | null
  chain_id: string | null
  is_store_brand: boolean
  unit_size: number | null
  unit: Unit | null
  external_ref: string | null
  pinned: boolean
  created_at: string
}

export interface ItemMapping {
  id: string
  user_id: string
  chain_id: string | null
  raw_key: string
  item_id: string
  product_id: string | null
  unit_size: number | null
  unit: Unit | null
  times_used: number
  updated_at: string
}

export interface Receipt {
  id: string
  user_id: string
  chain_id: string
  purchased_at: string
  total: number
  pant: number
  status: 'draft' | 'confirmed'
  photo_path: string | null
  ocr_text: string | null
  source: 'scan' | 'manual'
  note: string | null
  created_at: string
}

export interface ReceiptLine {
  id: string
  user_id: string
  receipt_id: string
  position: number
  raw_name: string
  item_id: string | null
  product_id: string | null
  quantity: number
  unit_size: number | null
  unit: Unit | null
  line_total: number
  discount: number
  is_pant: boolean
  shared: boolean
  created_at: string
}

export interface Price {
  id: string
  user_id: string
  chain_id: string
  item_id: string
  product_id: string | null
  price: number
  price_per_unit: number
  source: PriceSource
  observed_at: string // YYYY-MM-DD
  receipt_line_id: string | null
  ean: string | null
  external_ref: string | null
  created_at: string
}

export interface Flatmate {
  id: string
  user_id: string
  name: string
  archived: boolean
}

export interface LineShare {
  receipt_line_id: string
  flatmate_id: string
  user_id: string
  share: number
  settled_at: string | null
}

export interface UserSettings {
  user_id: string
  /** Busta Spesa (alimentari) del mese. */
  monthly_budget: number | null
  /** Budget di tutte le spese del mese (scheda Soldi). */
  total_budget: number | null
  weekly_budget: number | null
  second_store_min_saving: number
  pant_mode: 'subtract' | 'ignore'
  updated_at: string
}

export interface LoyaltySetting {
  user_id: string
  program: LoyaltyProgram
  percent: number
}

/** Vista v_line_spend: spesa vera per riga (senza pant, al netto del bonus fedeltà). */
export interface LineSpend {
  line_id: string
  user_id: string
  receipt_id: string
  chain_id: string
  purchased_at: string
  item_id: string | null
  category_id: string | null
  raw_name: string
  quantity: number
  unit_size: number | null
  unit: Unit | null
  line_total: number
  real_total: number
  shared: boolean
}

/** Vista v_current_prices: per voce e catena, l'ultimo prezzo da scontrino, altrimenti da API. */
export interface CurrentPrice {
  user_id: string
  item_id: string
  chain_id: string
  product_id: string | null
  price: number
  price_per_unit: number
  /** 'base': prezzo base dalla repo (src/domain/prices/base), solo dove manca un tuo prezzo. Mai nel database. */
  source: PriceSource | 'base'
  observed_at: string
}

/** Righe da inserire: i campi che il database riempie da solo diventano facoltativi. */
export type NewRow<T> = Omit<T, 'id' | 'user_id' | 'created_at'> & Partial<Pick<T & { id: string }, 'id'>>

/** Previsione "scontrino previsto": quanto pensi di spendere prima di entrare nel negozio. */
export interface Forecast {
  id: string
  created_at: string
  amount: number
  chain_id: string | null
  /** Voci che pensavi di comprare: il resto dello scontrino è "non previsto". */
  planned_item_ids: string[]
}

/** Tabella home_state (un documento jsonb per utente): preferenze e stato della Home. */
export interface HomeState {
  /** Non più usato (il budget ora segue il mese di calendario): resta per i dati già salvati. */
  payday_day: number
  forecasts: Forecast[]
  /** Non più usato (modalità esami tolta): resta per i dati già salvati. */
  exam_until: string | null
  /** Sfida di fine mese in corso: obiettivo al giorno fissato all'inizio. */
  challenge: { start: string; end: string; daily_target: number } | null
  /** Valuta mostrata in Spesa e in Soldi (solo etichetta, nessuna conversione). Assente = corone. */
  valute?: Partial<Valute>
}

export const DEFAULT_HOME_STATE: HomeState = { payday_day: 15, forecasts: [], exam_until: null, challenge: null }

/** Categorie della scheda Soldi (tutte le spese, non solo alimentari): lista fissa, vedi src/domain/money/categories.ts. */
/** Id di una categoria Soldi: una di base ('spesa', 'fuori', ...) o creata da te (slug). */
export type SpendCategory = string

/** Spesa o entrata. */
export type MoneyKind = 'expense' | 'income'

/** Tabella money_categories: modifiche alle categorie di base e categorie create da te. */
export interface MoneyCategoryRow {
  user_id: string
  id: string
  label: string
  icon: string
  kind: MoneyKind
  /** Budget del mese; per 'spesa' si usa user_settings.monthly_budget. */
  budget: number | null
  position: number
  hidden: boolean
  custom: boolean
  updated_at: string
}

/** Tabella recurring_payments: spesa o entrata fissa che si ripete ogni mese. */
export interface RecurringPayment {
  id: string
  user_id: string
  label: string
  amount_nok: number
  kind: MoneyKind
  category: SpendCategory
  /** 1-31 (31 = ultimo giorno del mese). */
  day_of_month: number
  /** 'YYYY-MM-01': primo mese in cui conta. */
  starts_on: string
  active: boolean
  created_at: string
}

/** Tabella payments: un pagamento (Apple Pay automatico o aggiunto a mano). */
export interface Payment {
  id: string
  user_id: string
  source: 'auto' | 'manual' | 'recurring'
  /** expense = spesa (anche i rimborsi, negativi); income = entrata. */
  kind: MoneyKind
  /** Testo dell'importo così come è arrivato ("312,50 kr"). */
  amount_raw: string | null
  /** Corone; null = da leggere (fuori dai totali). Negativo = rimborso. */
  amount_nok: number | null
  merchant: string
  card: string | null
  paid_at: string
  /** Scelta da te; null = indovinata dall'esercente. */
  category: SpendCategory | null
  chain_id: string | null
  /** new = arrivato da solo, da controllare (conta); ok = controllato; review = da sistemare; ignored = non è una spesa. */
  status: 'new' | 'ok' | 'review' | 'ignored'
  flag: 'amount' | 'duplicate' | null
  note: string | null
  receipt_id: string | null
  token_id: string | null
  dedupe_key: string | null
  created_at: string
}

/** Tabella merchant_rules: "questo esercente = questa categoria" (imparato dalle correzioni). */
export interface MerchantRule {
  id: string
  user_id: string
  merchant_key: string
  category: SpendCategory
  chain_id: string | null
  updated_at: string
}

/** Chiave di un dispositivo per i pagamenti automatici (mai l'impronta né la chiave in chiaro). */
export interface PaymentKey {
  id: string
  label: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

/** Corpo della richiesta del Comando Rapido a ingest_payment (stessi nomi della funzione SQL). */
export interface IngestBody {
  chiave: string
  importo: string
  esercente: string
  carta?: string | null
  quando?: string | null
}
