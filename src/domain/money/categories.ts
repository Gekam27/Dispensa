// Categorie della scheda Soldi: tutte le spese e le entrate, separate dalle categorie alimentari degli scontrini.
// Quelle di base vivono qui; in money_categories si salvano solo le tue modifiche e le categorie che crei.
import type { MoneyCategoryRow, MoneyKind, SpendCategory, UserSettings } from '../../data/types'

export interface SpendCategoryInfo { id: SpendCategory; label: string; icon: string; kind?: MoneyKind; hint?: string }

/** Categorie di spesa di base, nell'ordine in cui compaiono. */
export const SPEND_CATEGORIES: SpendCategoryInfo[] = [
  { id: 'spesa', label: 'Spesa', icon: '🛒', hint: 'supermercato' },
  { id: 'casa', label: 'Affitto e casa', icon: '🏠', hint: 'affitto, mobili, cose per la casa' },
  { id: 'bollette', label: 'Bollette', icon: '💡', hint: 'luce, internet, telefono' },
  { id: 'trasporti', label: 'Trasporti', icon: '🚆', hint: 'bus, treno, bici, taxi' },
  { id: 'fuori', label: 'Mangiare fuori', icon: '☕', hint: 'bar, ristoranti, delivery' },
  { id: 'abbonamenti', label: 'Abbonamenti', icon: '🔁', hint: 'Spotify, Netflix, iCloud' },
  { id: 'shopping', label: 'Shopping', icon: '🛍️', hint: 'vestiti, elettronica' },
  { id: 'svago', label: 'Svago', icon: '🎟️', hint: 'cinema, concerti, giochi' },
  { id: 'salute', label: 'Salute e sport', icon: '💊', hint: 'farmacia, palestra, medico' },
  { id: 'cura', label: 'Cura personale', icon: '🧴', hint: 'parrucchiere, cosmetici' },
  { id: 'studio', label: 'Studio', icon: '📚', hint: 'libri, corsi, tasse universitarie' },
  { id: 'viaggi', label: 'Viaggi', icon: '✈️', hint: 'voli, hotel, vacanze' },
  { id: 'regali', label: 'Regali', icon: '🎁', hint: 'regali e donazioni' },
  { id: 'altro', label: 'Altro', icon: '📦' },
]

/** Categorie di entrata di base. */
export const INCOME_CATEGORIES: SpendCategoryInfo[] = [
  { id: 'lavoro', label: 'Lavoro', icon: '💼', kind: 'income', hint: 'stipendio, lavoretti' },
  { id: 'borsa', label: 'Borsa di studio', icon: '🎓', kind: 'income', hint: 'Lånekassen, borse' },
  { id: 'famiglia', label: 'Dalla famiglia', icon: '🏡', kind: 'income' },
  { id: 'rimborsi', label: 'Soldi restituiti', icon: '↩️', kind: 'income', hint: 'coinquilini, amici, Vipps' },
  { id: 'entrate-altro', label: 'Altre entrate', icon: '💰', kind: 'income' },
]

/** Una categoria come la usa l'app: base + tue modifiche, oppure creata da te. */
export interface MoneyCategory {
  id: SpendCategory
  label: string
  icon: string
  kind: MoneyKind
  hint?: string
  budget: number | null
  position: number
  hidden: boolean
  custom: boolean
}

const BUILTIN: SpendCategoryInfo[] = [...SPEND_CATEGORIES, ...INCOME_CATEGORIES]
const BUILTIN_BY_ID = new Map(BUILTIN.map((c) => [c.id, c]))
export const isBuiltinCategory = (id: string) => BUILTIN_BY_ID.has(id)

/** Le categorie dell'utente: base (con le sue modifiche) + create da lui, in ordine. Il budget Spesa viene da monthly_budget. */
export function resolveCategories(rows: MoneyCategoryRow[], settings?: Pick<UserSettings, 'monthly_budget'> | null): MoneyCategory[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const out: MoneyCategory[] = BUILTIN.map((b, i) => {
    const r = byId.get(b.id)
    return {
      id: b.id, kind: b.kind ?? 'expense', hint: b.hint, custom: false,
      label: r?.label || b.label, icon: r?.icon || b.icon,
      budget: r?.budget ?? null, position: r?.position ?? i * 10, hidden: r?.hidden ?? false,
    }
  })
  for (const r of rows) {
    if (BUILTIN_BY_ID.has(r.id)) continue
    out.push({ id: r.id, label: r.label, icon: r.icon, kind: r.kind, budget: r.budget, position: r.position, hidden: r.hidden, custom: true })
  }
  const spesa = out.find((c) => c.id === 'spesa')!
  spesa.budget = settings?.monthly_budget ?? null
  return out.sort((a, b) => a.position - b.position || a.label.localeCompare(b.label, 'it'))
}

/** Categorie di base senza modifiche (prima che money_categories esista, o in un test). */
export const DEFAULT_CATEGORIES = resolveCategories([])

/** Cerca una categoria per id tra quelle dell'utente; una categoria sconosciuta (cancellata) diventa "Altro". */
export function categoryOf(id: SpendCategory | null | undefined, cats: MoneyCategory[] = DEFAULT_CATEGORIES): MoneyCategory | undefined {
  if (!id) return undefined
  return cats.find((c) => c.id === id) ?? cats.find((c) => c.id === 'altro')
}

/** Compatibilità: info della categoria di base (o di quelle passate). */
export const spendCategory = (id: SpendCategory | null | undefined, cats?: MoneyCategory[]) => categoryOf(id, cats)
export const isSpendCategory = (v: unknown): v is SpendCategory => typeof v === 'string' && /^[a-z0-9_-]{1,40}$/.test(v)

/** Id nuovo per una categoria creata dall'utente, dal nome ("Palestra Sit" → "palestra-sit"), unico. */
export function newCategoryId(label: string, taken: Iterable<string>): string {
  const base = label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'categoria'
  const used = new Set(taken)
  let id = `u-${base}`
  for (let n = 2; used.has(id); n++) id = `u-${base}-${n}`
  return id
}

/** Categoria di arrivo per l'entrata/spesa (la prima visibile se quella indicata non va bene). */
export const visibleOf = (cats: MoneyCategory[], kind: MoneyKind) => cats.filter((c) => c.kind === kind && !c.hidden)

/** Icone tra cui scegliere per una categoria. */
export const ICON_CHOICES = ['📦', '🏋️', '🐾', '🎮', '🎵', '🍷', '🚗', '🚲', '💻', '📱', '👶', '💇', '🎨', '⚽', '🏥', '🧾', '💳', '🏦', '🎓', '💼', '🎁', '🌱', '☕', '🍕']
