// Il modello che impara dalle tue correzioni, lato app: esempi dalle righe già salvate (Supabase o demo),
// copia sul telefono per quando sei offline, aggiornamento subito dopo ogni scontrino salvato.
import type { DataSource } from '../../data/source'
import { LineLearner, type Example } from './engine'

const KEY = 'dispensa-esempi-abbinamento-v1'
const MAX = 4000

let learner: LineLearner | null = null
let examples: Example[] | null = null
let loading: Promise<LineLearner> | null = null

function readLocal(): Example[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Example[]
  } catch {
    return []
  }
}

function writeLocal(list: Example[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)))
  } catch {
    /* spazio pieno: il modello resta in memoria */
  }
}

/** Il modello, costruito una volta per sessione. Senza rete usa la copia locale degli esempi. */
export function getLearner(ds: Pick<DataSource, 'listLineSpend'>): Promise<LineLearner> {
  if (learner) return Promise.resolve(learner)
  loading ??= (async () => {
    let list: Example[]
    try {
      const rows = await ds.listLineSpend()
      list = rows.filter((r) => r.item_id).map((r) => ({ name: r.raw_name, itemId: r.item_id!, chainId: r.chain_id, at: r.purchased_at }))
      writeLocal(list)
    } catch {
      list = readLocal()
    }
    examples = list
    learner = LineLearner.build(list)
    return learner
  })().finally(() => {
    loading = null
  })
  return loading
}

/** Aggiunge le righe appena confermate: il prossimo scontrino le riconosce già. */
export function learnFrom(newOnes: Example[]) {
  if (!newOnes.length) return
  examples = [...(examples ?? readLocal()), ...newOnes]
  writeLocal(examples)
  learner = LineLearner.build(examples)
}

/** Solo per i test. */
export function resetLearner() {
  learner = null
  examples = null
  loading = null
}
