// Client minimale per l'API Kassalapp (https://kassal.app/api).
// Piano gratuito "Hobby": 10.000 chiamate/mese, 60 richieste/minuto, solo uso personale
// e non commerciale. Prezzi aggiornati una volta al giorno verso le 09:00.
// Gira solo nel cron (scripts/sync-prezzi.ts): la chiave non deve mai finire nel browser.

export const KASSAL_BASE_URL = 'https://kassal.app/api/v1'

export interface KassalProduct {
  id: number
  name: string
  brand?: string | null
  ean?: string | null
  current_price?: number | { price?: number; unit_price?: number; date?: string } | null
  current_unit_price?: number | null
  weight?: number | null
  weight_unit?: string | null
  store?: { name?: string; code?: string } | null
}

/** Prezzo di un EAN in una catena, normalizzato dalla risposta di prices-bulk. */
export interface KassalStorePrice {
  ean: string
  name: string
  storeCode: string
  price: number | null
  unitPrice: number | null
  weight: number | null
  weightUnit: string | null
  /** Giorno (YYYY-MM-DD) dell'ultimo controllo del prezzo. */
  checkedAt: string | null
}

export interface KassalClientOptions {
  apiKey: string
  fetchImpl?: typeof fetch
  baseUrl?: string
  /** Millisecondi minimi tra due chiamate: 1100 resta sotto 60 al minuto. */
  minIntervalMs?: number
  /** Tetto di chiamate per esecuzione, per proteggere la quota mensile. */
  maxCallsPerRun?: number
  sleep?: (ms: number) => Promise<void>
}

export class KassalClient {
  private readonly apiKey: string
  private readonly fetchImpl: typeof fetch
  private readonly baseUrl: string
  private readonly minIntervalMs: number
  private readonly maxCallsPerRun: number
  private readonly sleep: (ms: number) => Promise<void>
  private lastCallAt = 0
  calls = 0

  constructor(opts: KassalClientOptions) {
    if (!opts.apiKey) throw new Error('Manca la chiave API di Kassalapp (KASSAL_API_KEY).')
    this.apiKey = opts.apiKey
    this.fetchImpl = opts.fetchImpl ?? fetch
    this.baseUrl = opts.baseUrl ?? KASSAL_BASE_URL
    this.minIntervalMs = opts.minIntervalMs ?? 1100
    this.maxCallsPerRun = opts.maxCallsPerRun ?? 300
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  private async request<T>(path: string, init: RequestInit = {}, attempt = 0): Promise<T> {
    if (this.calls >= this.maxCallsPerRun) {
      throw new Error(`Raggiunto il tetto di ${this.maxCallsPerRun} chiamate a Kassalapp per questa esecuzione.`)
    }
    const wait = this.lastCallAt + this.minIntervalMs - Date.now()
    if (wait > 0) await this.sleep(wait)
    this.lastCallAt = Date.now()
    this.calls++

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    if (res.status === 429 && attempt < 3) {
      await this.sleep((Number(res.headers.get('retry-after')) || 60) * 1000)
      return this.request<T>(path, init, attempt + 1)
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`Kassalapp ${res.status} su ${path}: ${text.slice(0, 200)}`)
    }
    return (await res.json()) as T
  }

  /** Cerca prodotti per testo. Ogni risultato è un prodotto in un negozio. */
  async searchProducts(search: string, size = 100): Promise<KassalProduct[]> {
    const q = new URLSearchParams({ search, size: String(Math.min(size, 100)) })
    return (await this.request<{ data?: KassalProduct[] }>(`/products?${q}`)).data ?? []
  }

  /** Prezzi per catena di molti EAN, in blocchi da 100 (il massimo per chiamata). */
  async bulkPrices(eans: string[], days = 30): Promise<KassalStorePrice[]> {
    const unique = [...new Set(eans.filter(Boolean))]
    const out: KassalStorePrice[] = []
    for (let i = 0; i < unique.length; i += 100) {
      const body = await this.request<{ data?: unknown[] }>('/products/prices-bulk', {
        method: 'POST',
        body: JSON.stringify({ eans: unique.slice(i, i + 100), days, aggregation: 'min' }),
      })
      for (const entry of body.data ?? []) out.push(...parseBulkEntry(entry))
    }
    return out
  }
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

type Loose = Record<string, unknown> & { [k: string]: any } // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Legge una voce di prices-bulk. La documentazione mostra solo un esempio accorciato,
 * quindi il parser accetta le forme plausibili dei campi (prezzo come numero o oggetto).
 */
export function parseBulkEntry(raw: unknown): KassalStorePrice[] {
  const e = raw as Loose | null
  if (!e?.ean) return []
  const stores: Loose[] = Array.isArray(e.stores) ? e.stores : []
  const out: KassalStorePrice[] = []
  for (const s of stores) {
    const code = s?.store?.code ?? s?.code ?? s?.store_code
    if (!code) continue
    const cp = s.current_price
    const cpObj = typeof cp === 'object' && cp !== null ? cp : null
    const checked = s.last_checked ?? cpObj?.date ?? s.date ?? null
    out.push({
      ean: String(e.ean),
      name: String(e.name ?? ''),
      storeCode: String(code),
      price: num(cpObj ? cpObj.price : cp) ?? num(s.price),
      unitPrice: num(s.current_unit_price) ?? num(cpObj?.unit_price) ?? num(s.unit_price),
      weight: num(e.weight),
      weightUnit: typeof e.weight_unit === 'string' ? e.weight_unit : null,
      checkedAt: checked ? String(checked).slice(0, 10) : null,
    })
  }
  return out
}
