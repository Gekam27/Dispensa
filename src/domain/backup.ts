// Backup di tutti i dati dell'utente: un file JSON che si può riaprire (ripristino) e un CSV
// delle righe per Excel/Numbers. Il piano gratuito di Supabase mette in pausa i progetti fermi:
// meglio avere sempre una copia.

/** Tabelle dell'utente, nell'ordine in cui vanno ripristinate (prima ciò a cui le altre puntano). */
export const BACKUP_TABLES = [
  'items', 'products', 'item_mappings', 'receipts', 'receipt_lines', 'prices',
  'flatmates', 'line_shares', 'user_settings', 'loyalty_settings', 'home_state',
  'product_price_history', 'size_changes', 'stores',
  // Scheda Soldi (dopo receipts: payments.receipt_id punta lì). Le chiavi dei dispositivi MAI: restano nel database.
  'payments', 'merchant_rules',
  // Budget (0010): categorie e spese fisse.
  'money_categories', 'recurring_payments',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]
export type BackupTables = Partial<Record<BackupTable, Record<string, unknown>[]>>

export interface Backup {
  app: 'dispensa'
  version: 1
  exported_at: string
  tables: BackupTables
}

export function makeBackup(tables: BackupTables, now = new Date()): Backup {
  return { app: 'dispensa', version: 1, exported_at: now.toISOString(), tables }
}

/** Legge un file di backup; errore chiaro se non è un backup di Dispensa. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Il file non è un JSON valido.')
  }
  const b = data as Partial<Backup>
  if (b?.app !== 'dispensa' || b.version !== 1 || typeof b.tables !== 'object' || !b.tables) {
    throw new Error('Questo file non è un backup di Dispensa.')
  }
  for (const k of Object.keys(b.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(k)) throw new Error(`Tabella sconosciuta nel backup: ${k}`)
    if (!Array.isArray((b.tables as Record<string, unknown>)[k])) throw new Error(`Tabella ${k} non valida.`)
  }
  return b as Backup
}

export const backupRows = (b: Backup) => Object.values(b.tables).reduce((n, rows) => n + (rows?.length ?? 0), 0)

/** Una riga per articolo: data, catena, nome sullo scontrino, voce, quantità, importo. */
export function linesCsv(
  tables: BackupTables,
  names: { chain: (id: string) => string; item: (id: string | null) => string },
): string {
  const receipts = new Map((tables.receipts ?? []).map((r) => [r.id as string, r]))
  const rows = (tables.receipt_lines ?? [])
    .map((l) => ({ l, r: receipts.get(l.receipt_id as string) }))
    .filter((x) => x.r)
    .sort((a, b) => String(a.r!.purchased_at).localeCompare(String(b.r!.purchased_at)) || Number(a.l.position) - Number(b.l.position))
  const head = ['data', 'catena', 'riga scontrino', 'voce', 'quantità', 'importo', 'pant']
  const out = rows.map(({ l, r }) => [
    String(r!.purchased_at).slice(0, 10), names.chain(r!.chain_id as string), l.raw_name, names.item((l.item_id as string) ?? null),
    l.quantity, l.line_total, l.is_pant ? 'sì' : '',
  ])
  return [head, ...out].map((cols) => cols.map(csvCell).join(';')).join('\r\n') + '\r\n'
}

// Punto e virgola e virgola decimale: Excel con impostazioni europee lo apre già in colonne.
// Celle che iniziano con = + - @ tab o a capo: Excel/Numbers le prenderebbero per formule (CSV injection,
// es. un nome di negozio "=HYPERLINK(...)"): davanti un apostrofo e restano testo. I numeri veri restano numeri.
export function csvCell(v: unknown): string {
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '')
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
