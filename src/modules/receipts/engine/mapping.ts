// Riga di scontrino → voce generica (macinato, pollo, riso...).
// Ordine: abbinamento ricordato (item_mappings, prima per catena) > parole già confermate in una voce
// (items.search_terms, anche con errori OCR) > dizionario norvegese → voce. L'utente conferma una volta, poi si ricorda.

import type { Item, ItemMapping, Unit } from '../../../data/types'
import { rawKey } from '../../../domain/normalize'
import type { Prediction } from './learn'

export interface Suggestion {
  /** Voce esistente; null se va creata (newItem) o non si sa. */
  itemId: string | null
  /** Voce da creare se non c'è ancora (dal dizionario). */
  newItem?: { name: string; category_id: string; unit: Unit }
  /** model = imparata dalle tue correzioni; semantic = per significato (modello nel browser). */
  source: 'remembered' | 'learned' | 'model' | 'keyword' | 'fuzzy' | 'semantic' | 'none'
  score: number
  needsConfirmation: boolean
  /** Per 'model': la riga già confermata a cui somiglia. */
  like?: string
}

/** Marche e linee private: non dicono cos'è il prodotto. */
const BRAND_WORDS = new Set([
  'rema', 'first', 'price', 'eldorado', 'xtra', 'extra', 'coop', 'prior', 'gilde', 'nortura', 'tine', 'synnøve', 'synnove',
  'kiwi', 'meny', 'unil', 'jacobs', 'utvalgte', 'folkets', 'god', 'morgen', 'fersk', 'norsk', 'ekte', 'eldhus', 'bunnpris',
  'spar', 'joker', 'mills', 'stabburet', 'toro', 'freia', 'idun', 'nora', 'kavli', 'old', 'el', 'paso', 'barilla', 'bama',
  'smak', 'lerum', 'hatting', 'obs', 'prix', 'mega',
])

type Entry = [name: string, category: string, unit: Unit, keywords: string]
/** Dizionario: voce (italiano, come la usa Mario) ← parole norvegesi dello scontrino. Categorie = tabella categories. */
const DICTIONARY: Entry[] = [
  ['Macinato', 'carne', 'kg', 'kjøttdeig karbonadedeig deig'],
  ['Pollo', 'carne', 'kg', 'kylling kyllingfilet kyllinglår kyllingbryst'],
  ['Tacchino', 'carne', 'kg', 'kalkun kalkunfilet'],
  ['Maiale', 'carne', 'kg', 'svin svinekotelett svinefilet nakkekoteletter'],
  ['Manzo', 'carne', 'kg', 'biff entrecote storfe'],
  ['Bacon', 'carne', 'kg', 'bacon'],
  ['Salsiccia', 'carne', 'kg', 'pølse pølser wienerpølse grillpølse'],
  ['Prosciutto', 'carne', 'kg', 'skinke kokt'],
  ['Salame', 'carne', 'kg', 'salami'],
  ['Salmone', 'pesce', 'kg', 'laks laksefilet'],
  ['Merluzzo', 'pesce', 'kg', 'torsk torskefilet sei'],
  ['Pesce', 'pesce', 'kg', 'fiskekaker fiskepinner fiskeboller'],
  ['Gamberi', 'pesce', 'kg', 'reker'],
  ['Tonno', 'pesce', 'kg', 'tunfisk'],
  ['Latte', 'latticini', 'l', 'melk lettmelk helmelk skummet skummetmelk'],
  ['Latte vegetale', 'latticini', 'l', 'havredrikk soyadrikk mandeldrikk'],
  ['Uova', 'latticini', 'pz', 'egg'],
  ['Formaggio', 'latticini', 'kg', 'ost norvegia jarlsberg gulost brunost'],
  ['Mozzarella', 'latticini', 'kg', 'mozzarella'],
  ['Parmigiano', 'latticini', 'kg', 'parmesan parmigiano'],
  ['Burro', 'latticini', 'kg', 'smør meierismør'],
  ['Margarina', 'latticini', 'kg', 'margarin'],
  ['Yogurt', 'latticini', 'kg', 'yoghurt skyr'],
  ['Panna', 'latticini', 'l', 'fløte matfløte kremfløte'],
  ['Panna acida', 'latticini', 'l', 'rømme lettrømme'],
  ['Quark', 'latticini', 'kg', 'kesam cottage'],
  ['Riso', 'pasta-riso', 'kg', 'ris jasminris basmati basmatiris risotto'],
  ['Pasta', 'pasta-riso', 'kg', 'pasta spaghetti penne fusilli makaroni tagliatelle lasagne'],
  ['Noodles', 'pasta-riso', 'kg', 'nudler'],
  ['Fagioli', 'pasta-riso', 'kg', 'bønner kidneybønner'],
  ['Ceci', 'pasta-riso', 'kg', 'kikerter'],
  ['Lenticchie', 'pasta-riso', 'kg', 'linser'],
  ['Farina', 'dispensa', 'kg', 'mel hvetemel siktet'],
  ['Zucchero', 'dispensa', 'kg', 'sukker'],
  ['Sale', 'dispensa', 'kg', 'salt'],
  ['Olio', 'dispensa', 'l', 'olje olivenolje rapsolje'],
  ['Pomodori pelati', 'dispensa', 'kg', 'knuste hakkede hermetiske passata'],
  ['Ketchup', 'dispensa', 'kg', 'ketchup'],
  ['Maionese', 'dispensa', 'kg', 'majones'],
  ['Spezie', 'dispensa', 'kg', 'krydder kryddermix taco'],
  ['Caffè', 'dispensa', 'kg', 'kaffe filterkaffe kapsler'],
  ['Tè', 'dispensa', 'pz', 'te'],
  ['Marmellata', 'dispensa', 'kg', 'syltetøy'],
  ['Miele', 'dispensa', 'kg', 'honning'],
  ['Cereali', 'pane-cereali', 'kg', 'müsli musli frokostblanding cornflakes granola havregryn'],
  ['Pane', 'pane-cereali', 'pz', 'brød grovbrød loff baguett rundstykker ciabatta'],
  ['Tortilla', 'pane-cereali', 'pz', 'tortilla lomper wraps'],
  ['Crackers', 'pane-cereali', 'kg', 'knekkebrød'],
  ['Banane', 'frutta-verdura', 'kg', 'banan bananer'],
  ['Mele', 'frutta-verdura', 'kg', 'eple epler'],
  ['Pere', 'frutta-verdura', 'kg', 'pære pærer'],
  ['Arance', 'frutta-verdura', 'kg', 'appelsin appelsiner klementiner'],
  ['Limoni', 'frutta-verdura', 'kg', 'sitron sitroner lime'],
  ['Uva', 'frutta-verdura', 'kg', 'druer'],
  ['Frutti di bosco', 'frutta-verdura', 'kg', 'jordbær blåbær bringebær'],
  ['Avocado', 'frutta-verdura', 'pz', 'avokado'],
  ['Pomodori', 'frutta-verdura', 'kg', 'tomat tomater cherrytomater'],
  ['Cetriolo', 'frutta-verdura', 'pz', 'agurk'],
  ['Peperoni', 'frutta-verdura', 'kg', 'paprika'],
  ['Cipolle', 'frutta-verdura', 'kg', 'løk rødløk gulløk vårløk'],
  ['Aglio', 'frutta-verdura', 'kg', 'hvitløk'],
  ['Patate', 'frutta-verdura', 'kg', 'potet poteter'],
  ['Carote', 'frutta-verdura', 'kg', 'gulrot gulrøtter'],
  ['Broccoli', 'frutta-verdura', 'kg', 'brokkoli'],
  ['Insalata', 'frutta-verdura', 'pz', 'salat isbergsalat ruccola'],
  ['Spinaci', 'frutta-verdura', 'kg', 'spinat'],
  ['Funghi', 'frutta-verdura', 'kg', 'sopp champignon'],
  ['Zucchine', 'frutta-verdura', 'kg', 'squash'],
  ['Cavolo', 'frutta-verdura', 'kg', 'kål blomkål'],
  ['Mais', 'surgelati', 'kg', 'mais'],
  ['Piselli', 'surgelati', 'kg', 'erter'],
  ['Pizza surgelata', 'surgelati', 'pz', 'pizza grandiosa'],
  ['Bibite', 'bevande', 'l', 'brus cola pepsi solo fanta sprite'],
  ['Acqua', 'bevande', 'l', 'vann farris imsdal bonaqua'],
  ['Succo', 'bevande', 'l', 'juice appelsinjuice eplejuice'],
  ['Birra', 'bevande', 'l', 'øl pils lager'],
  ['Cioccolato', 'snack', 'kg', 'sjokolade melkesjokolade kvikk'],
  ['Patatine', 'snack', 'kg', 'chips potetgull'],
  ['Biscotti', 'snack', 'kg', 'kjeks'],
  ['Carta igienica', 'casa', 'pz', 'toalettpapir dopapir'],
  ['Scottex', 'casa', 'pz', 'tørkerull kjøkkenrull'],
  ['Detersivo piatti', 'casa', 'l', 'oppvaskmiddel zalo'],
  ['Pastiglie lavastoviglie', 'casa', 'pz', 'maskinoppvask oppvasktabletter'],
  ['Detersivo bucato', 'casa', 'l', 'vaskemiddel tøyvask'],
  ['Ammorbidente', 'casa', 'l', 'tøymykner'],
  ['Sacchi spazzatura', 'casa', 'pz', 'søppelpose søppelsekk avfallspose'],
  ['Sacchetto spesa', 'casa', 'pz', 'pose bærepose handlepose plastpose'],
  ['Alluminio e pellicola', 'casa', 'pz', 'aluminiumsfolie plastfolie bakepapir'],
  ['Shampoo', 'igiene', 'l', 'sjampo shampoo balsam'],
  ['Sapone', 'igiene', 'l', 'såpe håndsåpe dusjsåpe'],
  ['Dentifricio', 'igiene', 'pz', 'tannkrem'],
  ['Spazzolino', 'igiene', 'pz', 'tannbørste'],
  ['Deodorante', 'igiene', 'pz', 'deodorant deo'],
  ['Lampadine', 'elettronica', 'pz', 'lyspære lyspærer led'],
  ['Batterie', 'elettronica', 'pz', 'batteri batterier'],
  ['Caricatore', 'elettronica', 'pz', 'lader'],
  ['Cavo', 'elettronica', 'pz', 'kabel usb'],
]

/** Le voci del dizionario, per l'abbinamento per significato. */
export const dictionaryVoci = () => DICTIONARY.map(([name, category_id, unit, keywords]) => ({ name, category_id, unit, keywords }))

const fold = (w: string) => w.replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a')
const KEYWORDS = DICTIONARY.flatMap(([name, category_id, unit, kws]) => kws.split(' ').map((kw) => ({ kw, f: fold(kw), name, category_id, unit })))
  .sort((a, b) => b.kw.length - a.kw.length)

// Lettere lette male dall'OCR dentro le parole.
const OCR_LETTER_FIX: [RegExp, string][] = [[/0(?=[a-zæøå])/g, 'o'], [/(?<=[a-zæøå])0/g, 'o'], [/(?<=[a-zæøå])1(?=[a-zæøå])/g, 'l']]

/** Parole che descrivono il prodotto: minuscolo, senza formato, IVA, marche. "REMA KJØTTDEIG 400G 14%" → "kjøttdeig". */
export function productWords(name: string): string {
  let s = String(name).toLowerCase().normalize('NFC')
    .replace(/\b(\d+\s?x\s?)?\d+([.,]\d+)?\s?(g|gr|kg|l|ltr|dl|cl|ml|stk|pk|pakn)\b/g, ' ')
    .replace(/\b\d+\s?(%|pst)/g, ' ')
  for (const [re, rep] of OCR_LETTER_FIX) s = s.replace(re, rep)
  return s
    .replace(/[^a-zæøåäöü\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !BRAND_WORDS.has(w))
    .join(' ')
    .trim()
}

function trigrams(s: string) {
  const t = new Set<string>()
  const p = `  ${s} `
  for (let i = 0; i < p.length - 2; i++) t.add(p.slice(i, i + 3))
  return t
}

/** Somiglianza a trigrammi, regge gli errori OCR ("kjottdeig" ~ "kjøttdeig"). */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  const A = trigrams(fold(a))
  const B = trigrams(fold(b))
  let inter = 0
  for (const x of A) if (B.has(x)) inter++
  return (2 * inter) / (A.size + B.size)
}

function keywordMatch(words: string): { name: string; category_id: string; unit: Unit; score: number } | null {
  const ws = words.split(' ').map(fold)
  for (const k of KEYWORDS) if (ws.includes(k.f)) return { ...k, score: 0.8 }
  // parole composte: "kyllingbryst", "grovbrødmix" (solo parole chiave di almeno 4 lettere)
  for (const k of KEYWORDS) {
    if (k.f.length >= 4 && ws.some((w) => w.startsWith(k.f) || (w.endsWith(k.f) && w.length - k.f.length <= 8))) return { ...k, score: 0.65 }
  }
  return null
}

const findItemByName = (items: Item[], name: string) => items.find((i) => !i.archived && i.name.toLowerCase() === name.toLowerCase())

/**
 * Proposta di voce per una riga.
 * @param remembered l'abbinamento salvato per rawKey(name) (da DataSource.findMapping)
 * @param items le voci dell'utente (search_terms = parole già confermate)
 * @param learned la previsione del modello che impara dalle correzioni (LineLearner.predict)
 */
export function suggestItem(name: string, remembered: ItemMapping | null, items: Item[], learned: Prediction | null = null): Suggestion {
  if (remembered && items.some((i) => i.id === remembered.item_id && !i.archived)) {
    return { itemId: remembered.item_id, source: 'remembered', score: 1, needsConfirmation: false }
  }
  const words = productWords(name)
  if (!words) return { itemId: null, source: 'none', score: 0, needsConfirmation: true }

  // Parole già confermate su una voce: esatte → sicuro; simili (errore OCR) → da confermare.
  let best: { item: Item; s: number } | null = null
  for (const item of items) {
    if (item.archived) continue
    for (const term of item.search_terms) {
      const s = similarity(words, term)
      if (!best || s > best.s) best = { item, s }
    }
  }
  if (best && best.s === 1) return { itemId: best.item.id, source: 'learned', score: 0.95, needsConfirmation: false }

  // Modello che impara: tiene conto di tutte le righe confermate, anche abbreviate in modi diversi.
  const model = learned && items.some((i) => i.id === learned.itemId && !i.archived) ? learned : null
  const fromModel = (m: Prediction): Suggestion => ({
    itemId: m.itemId, source: 'model', score: m.score, like: m.nearest,
    // quasi identica a righe confermate e senza voci concorrenti: non serve chiedere
    needsConfirmation: !(m.score >= 0.9 && m.margin >= 0.9),
  })
  if (model && model.score >= 0.6 && model.margin >= 0.6 && (!best || best.s < 0.75 || model.score >= best.s)) return fromModel(model)
  if (best && best.s >= 0.75) return { itemId: best.item.id, source: 'fuzzy', score: Math.round(best.s * 100) / 100, needsConfirmation: true }

  const kw = keywordMatch(words)
  if (kw) {
    const existing = findItemByName(items, kw.name)
    return existing
      ? { itemId: existing.id, source: 'keyword', score: kw.score, needsConfirmation: true }
      : { itemId: null, newItem: { name: kw.name, category_id: kw.category_id, unit: kw.unit }, source: 'keyword', score: kw.score, needsConfirmation: true }
  }
  if (model && model.score >= 0.35) return fromModel(model)
  if (best && best.s >= 0.5) return { itemId: best.item.id, source: 'fuzzy', score: Math.round(best.s * 100) / 100, needsConfirmation: true }
  return { itemId: null, source: 'none', score: 0, needsConfirmation: true }
}

/** Chiave per item_mappings.raw_key (stessa funzione del resto dell'app). */
export const mappingKey = (name: string) => rawKey(name)

/** search_terms aggiornati dopo una conferma: la prossima volta la riga si riconosce anche in un'altra catena. */
export function withLearnedTerm(item: Item, name: string): string[] | null {
  const w = productWords(name)
  if (!w || item.search_terms.includes(w)) return null
  return [...item.search_terms, w]
}
