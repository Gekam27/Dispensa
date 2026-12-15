// Modello per significato nel browser (transformers.js + multilingual-e5-small, quantizzato).
// Facoltativo: si attiva in "Abbinamento per significato", si scarica una volta (circa 120 MB) e poi resta
// nella cache del browser. Lavora tutto sul telefono: le righe degli scontrini non escono.
import type { Embedder } from './engine'

export const SEMANTIC_MODEL = 'Xenova/multilingual-e5-small'
const KEY = 'dispensa-abbinamento-semantico'

export const semanticEnabled = () => typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'
export const setSemanticEnabled = (on: boolean) => (on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY))

let loaded: Promise<Embedder> | null = null
/** Vettori dei bersagli (voci), riusati da uno scontrino all'altro. */
export const embedCache = new Map<string, number[]>()

/** Carica il modello (la prima volta lo scarica). onProgress: 0..1. */
export function loadEmbedder(onProgress?: (p: number) => void): Promise<Embedder> {
  loaded ??= (async () => {
    const { pipeline } = await import('@huggingface/transformers')
    const extractor = await pipeline('feature-extraction', SEMANTIC_MODEL, {
      dtype: 'q8',
      progress_callback: (info) => {
        if (info.status === 'progress_total') onProgress?.(info.progress / 100)
      },
    })
    return {
      async embed(texts: string[], kind: 'query' | 'passage') {
        const out = await extractor(texts.map((t) => `${kind}: ${t}`), { pooling: 'mean', normalize: true })
        return out.tolist() as number[][]
      },
    }
  })().catch((e) => {
    loaded = null
    throw e
  })
  return loaded
}
