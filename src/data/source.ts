import type { BackupTables } from '../domain/backup'
import type {
  Category, Chain, CurrentPrice, Flatmate, HomeState, LineShare, Product, Item, ItemMapping, LineSpend, LoyaltySetting, NewRow, Price, Receipt,
  ReceiptLine, UserSettings,
} from './types'

export interface DateRange {
  from?: string // ISO, incluso
  to?: string // ISO, escluso
}

export type NewReceipt = Pick<Receipt, 'chain_id' | 'purchased_at' | 'total'> & Partial<Omit<Receipt, 'user_id' | 'created_at'>>
export type NewLine = Omit<NewRow<ReceiptLine>, 'receipt_id' | 'position' | 'discount' | 'shared'> &
  Partial<Pick<ReceiptLine, 'discount' | 'shared'>>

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

  /** Tutti i dati dell'utente, tabella per tabella (backup). */
  exportAll(): Promise<BackupTables>
  /** Ripristina un backup: aggiunge o aggiorna per id, non cancella niente. Restituisce le righe scritte. */
  importAll(tables: BackupTables): Promise<number>
  /** Stato della Home (Lånekassen, previsioni, modalità esami, sfida): sempre completo, con i valori predefiniti. */
  getHomeState(): Promise<HomeState>
  saveHomeState(patch: Partial<HomeState>): Promise<HomeState>
}
