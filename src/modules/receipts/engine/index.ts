// API del motore scontrini: foto → OCR → righe → proposte di voce → stato della correzione.
import type { DataSource } from '../../../data/source'
import { recognize } from './ocr'
import { parseReceipt, type ParsedReceipt } from './parse'
import { mappingKey, suggestItem, type Suggestion } from './mapping'
import { startReview, type ReviewState } from './review'
import type { LineLearner } from './learn'
import { semanticSuggest, semanticTargets, type Embedder } from './semantic'

export * from './parse'
export * from './review'
export { CHAIN_RULES, detectChain, looksLikeCoop, UNKNOWN_CHAIN } from './chains'
export { suggestItem, dictionaryVoci, productWords, similarity, mappingKey, withLearnedTerm, type Suggestion } from './mapping'
export { LineLearner, features, type Example, type Prediction } from './learn'
export { semanticSuggest, semanticTargets, SEMANTIC_MIN, type Embedder, type SemanticTarget } from './semantic'
export { textLinesFromItems, extractPdfText, type PdfTextItem } from './pdfText'
export { parseDigital, receiptKindOf, type ImportKind } from './digital'
export { recognize, getWorker, terminateWorker, binarize } from './ocr'
export { readWithGemini, fromGemini, GEMINI_MODEL, GeminiError } from './gemini'

/** Sotto questa qualità la schermata propone "Riprova con Gemini". */
export const QUALITY_THRESHOLD = 0.7

export interface MatchHelpers {
  /** Modello che impara dalle righe già confermate. */
  learner?: LineLearner | null
  /** Modello per significato (facoltativo, scaricato una volta): solo per le righe rimaste senza proposta. */
  embedder?: Embedder | null
  embedCache?: Map<string, number[]>
}

/** Proposte di voce per ogni riga articolo (abbinamenti ricordati + modello che impara + voci + dizionario + significato). */
export async function suggestFor(receipt: ParsedReceipt, ds: Pick<DataSource, 'findMapping' | 'listItems'>, help: MatchHelpers = {}): Promise<Record<string, Suggestion>> {
  const items = await ds.listItems()
  const out: Record<string, Suggestion> = {}
  const lines = receipt.lines.filter((l) => l.kind === 'item')
  await Promise.all(lines.map(async (l) => {
    const remembered = await ds.findMapping(receipt.chainId, mappingKey(l.name))
    out[l.id] = suggestItem(l.name, remembered, items, help.learner?.predict(l.name, receipt.chainId) ?? null)
  }))
  const open = lines.filter((l) => out[l.id].source === 'none')
  if (help.embedder && open.length) {
    try {
      const sem = await semanticSuggest(open.map((l) => l.name), semanticTargets(items), help.embedder, help.embedCache)
      open.forEach((l, i) => { if (sem[i]) out[l.id] = sem[i] })
    } catch {
      /* il modello per significato è un aiuto: se non va, restano le proposte normali */
    }
  }
  return out
}

export async function reviewFor(receipt: ParsedReceipt, ds: Pick<DataSource, 'findMapping' | 'listItems'>, help: MatchHelpers = {}): Promise<ReviewState> {
  return startReview(receipt, await suggestFor(receipt, ds, help))
}

/** Foto → stato della correzione (solo OCR locale). */
export async function scanReceipt(photo: Blob, ds: Pick<DataSource, 'findMapping' | 'listItems'>, onProgress?: (p: number) => void, help: MatchHelpers = {}) {
  const ocr = await recognize(photo, { onProgress })
  const receipt = parseReceipt(ocr.lines)
  return { ocrText: ocr.text, review: await reviewFor(receipt, ds, help), lowQuality: receipt.quality < QUALITY_THRESHOLD }
}
