import type { BackupTables } from '../domain/backup'
import type {
  Category, Chain, CurrentPrice, Flatmate, HomeState, IngestBody, LineShare, MerchantRule, Product, Item, ItemMapping, LineSpend, LoyaltySetting,
  MoneyCategoryRow, NewRow, Payment, PaymentKey, Price, Receipt, ReceiptLine, RecurringPayment, UserSettings,
} from './types'

export interface DateRange {
  from?: string // ISO, incluso
  to?: string // ISO, escluso
}

export type NewReceipt = Pick<Receipt, 'chain_id' | 'purchased_at' | 'total'> & Partial<Omit<Receipt, 'user_id' | 'created_at'>>
export type NewLine = Omit<NewRow<ReceiptLine>, 'receipt_id' | 'position' | 'discount' | 'shared'> &
  Partial<Pick<ReceiptLine, 'discount' | 'shared'>>

/** Pagamento aggiunto a mano (source 'manual'). */
export type NewPayment = Pick<Payment, 'amount_nok' | 'merchant' | 'paid_at'> &
  Partial<Pick<Payment, 'amount_raw' | 'category' | 'chain_id' | 'note' | 'card' | 'status' | 'kind' | 'dedupe_key'>> &
  { source?: 'manual' | 'recurring' }
/** Cosa si può cambiare di un pagamento dall'app. */
export type PaymentPatch = Partial<Pick<Payment, 'amount_nok' | 'merchant' | 'category' | 'chain_id' | 'status' | 'flag' | 'note' | 'receipt_id' | 'paid_at' | 'kind'>>
/** Riga completa: con upsert di più righe insieme, un campo mancante diventerebbe null. */
export type NewMoneyCategory = Omit<MoneyCategoryRow, 'user_id' | 'updated_at'>
export type NewRecurring = Pick<RecurringPayment, 'label' | 'amount_nok' | 'kind' | 'category' | 'day_of_month'> &
  Partial<Pick<RecurringPayment, 'id' | 'starts_on' | 'active'>>
export type NewMerchantRule = Pick<MerchantRule, 'merchant_key' | 'category' | 'chain_id'>

/**
 * L'unico punto da cui l'app legge e scrive i dati. Due implementazioni:
 * Supabase (vera) e memoria (demo/test). I moduli usano solo questa interfaccia.
 */
export interface DataSource {
  readonly kind: 'supabase' | 'memory'

  listChains(): Promise<Chain[]>
  listCategories(): Promise<Category[]>

  listItems(): Promise<Item[]>
  saveItem(item: NewRow<Item> & { id?: string }): Promise<Item>

  /** Abbinamento ricordato per una riga (prima per catena, poi valido ovunque). */
  findMapping(chainId: string, rawKey: string): Promise<ItemMapping | null>
  saveMapping(m: Omit<NewRow<ItemMapping>, 'times_used' | 'updated_at'>): Promise<ItemMapping>

  listReceipts(range?: DateRange): Promise<Receipt[]>
  getReceipt(id: string): Promise<{ receipt: Receipt; lines: ReceiptLine[] } | null>
  /** Salva scontrino + righe; se confermato, registra anche i prezzi (fonte 'receipt'). */
  saveReceipt(receipt: NewReceipt, lines: NewLine[]): Promise<Receipt>
  deleteReceipt(id: string): Promise<void>
  /** Carica la foto nel bucket privato e restituisce il percorso da mettere in receipts.photo_path. */
  uploadReceiptPhoto(receiptId: string, photo: Blob): Promise<string>

  listLineSpend(range?: DateRange): Promise<LineSpend[]>
  listCurrentPrices(itemId?: string): Promise<CurrentPrice[]>
  listPriceHistory(itemId: string): Promise<Price[]>
  listProducts(): Promise<Product[]>
  /** Vista v_product_prices: ultimo prezzo per prodotto e catena (scontrino prima di API). */
  listProductPrices(itemId?: string): Promise<(Omit<CurrentPrice, 'product_id'> & { product_id: string })[]>
  /** Prezzi dall'API esterna (fonte 'api'). */
  addApiPrices(prices: NewRow<Price>[]): Promise<void>
  /** Prezzi pagati davvero ma senza scontrino in Dispensa (resoconto dei vecchi scontrini): fonte 'receipt'. */
  addReceiptPrices(prices: NewRow<Price>[]): Promise<void>

  listFlatmates(): Promise<Flatmate[]>
  saveFlatmate(f: Pick<Flatmate, 'name'> & Partial<Pick<Flatmate, 'id' | 'archived'>>): Promise<Flatmate>
  listLineShares(): Promise<LineShare[]>
  /** Sostituisce le quote di una riga (vuoto = non più condivisa) e aggiorna receipt_lines.shared. */
  setLineShares(lineId: string, shares: Pick<LineShare, 'flatmate_id' | 'share'>[]): Promise<void>
  /** Segna come saldate (o non saldate, con null) tutte le quote aperte di un coinquilino. */
  settleFlatmate(flatmateId: string, at: string | null): Promise<void>

  getSettings(): Promise<UserSettings>
  saveSettings(s: Partial<Omit<UserSettings, 'user_id' | 'updated_at'>>): Promise<UserSettings>
  listLoyalty(): Promise<LoyaltySetting[]>
  saveLoyalty(program: LoyaltySetting['program'], percent: number): Promise<void>

  /** Scheda Soldi: pagamenti (Apple Pay automatici e a mano), dal più recente. */
  listPayments(range?: DateRange): Promise<Payment[]>
  addPayment(p: NewPayment): Promise<Payment>
  updatePayment(id: string, patch: PaymentPatch): Promise<Payment>
  deletePayment(id: string): Promise<void>
  /** Regole imparate "esercente → categoria". */
  listMerchantRules(): Promise<MerchantRule[]>
  /** Aggiunge o aggiorna la regola per quella chiave. */
  saveMerchantRule(r: NewMerchantRule): Promise<MerchantRule>
  /** Movimenti delle spese fisse: aggiunge quelli che mancano (stessa dedupe_key = già creato, si salta). */
  addRecurringOccurrences(rows: (NewPayment & { dedupe_key: string })[]): Promise<number>
  /** Le tue categorie Soldi (solo modifiche e categorie nuove: quelle di base sono nel codice). */
  listMoneyCategories(): Promise<MoneyCategoryRow[]>
  /** Salva più categorie insieme (aggiunge o aggiorna per id). */
  saveMoneyCategories(rows: NewMoneyCategory[]): Promise<void>
  deleteMoneyCategory(id: string): Promise<void>
  /** Spese ed entrate fisse. */
  listRecurring(): Promise<RecurringPayment[]>
  saveRecurring(r: NewRecurring): Promise<RecurringPayment>
  deleteRecurring(id: string): Promise<void>
  /** Nuova chiave per un dispositivo: restituita in chiaro UNA sola volta (nel database solo l'impronta). */
  createPaymentKey(label: string): Promise<string>
  listPaymentKeys(): Promise<PaymentKey[]>
  revokePaymentKey(id: string): Promise<void>
  /** Imbuca un pagamento come fa il Comando Rapido (senza login, solo con la chiave). Errore "rifiutato" se non va. */
  ingestPayment(body: IngestBody): Promise<void>

  /** Tutti i dati dell'utente, tabella per tabella (backup). */
  exportAll(): Promise<BackupTables>
  /** Ripristina un backup: aggiunge o aggiorna per id, non cancella niente. Restituisce le righe scritte. */
  importAll(tables: BackupTables): Promise<number>
  /** Stato della Home (previsioni, sfida): sempre completo, con i valori predefiniti. */
  getHomeState(): Promise<HomeState>
  saveHomeState(patch: Partial<HomeState>): Promise<HomeState>
}
