// API del motore scontrini: foto → OCR → righe → proposte di voce → stato della correzione.
import type { DataSource } from '../../../data/source'
import { recognize } from './ocr'
import { parseReceipt, type ParsedReceipt } from './parse'
import { mappingKey, suggestItem, type Suggestion } from './mapping'
import { startReview, type ReviewState } from './review'

export * from './parse'
export * from './review'
export { CHAIN_RULES, detectChain, looksLikeCoop, UNKNOWN_CHAIN } from './chains'
export { suggestItem, productWords, similarity, mappingKey, withLearnedTerm, type Suggestion } from './mapping'
export { recognize, getWorker, terminateWorker, binarize } from './ocr'
export { readWithGemini, fromGemini, GEMINI_MODEL, GeminiError } from './gemini'

/** Sotto questa qualità la schermata propone "Riprova con Gemini". */
export const QUALITY_THRESHOLD = 0.7

/** Proposte di voce per ogni riga articolo (abbinamenti ricordati + voci + dizionario). */
export async function suggestFor(receipt: ParsedReceipt, ds: Pick<DataSource, 'findMapping' | 'listItems'>): Promise<Record<string, Suggestion>> {
  const items = await ds.listItems()
  const out: Record<string, Suggestion> = {}
  await Promise.all(receipt.lines.filter((l) => l.kind === 'item').map(async (l) => {
    const remembered = await ds.findMapping(receipt.chainId, mappingKey(l.name))
    out[l.id] = suggestItem(l.name, remembered, items)
  }))
  return out
}

export async function reviewFor(receipt: ParsedReceipt, ds: Pick<DataSource, 'findMapping' | 'listItems'>): Promise<ReviewState> {
  return startReview(receipt, await suggestFor(receipt, ds))
}

/** Foto → stato della correzione (solo OCR locale). */
export async function scanReceipt(photo: Blob, ds: Pick<DataSource, 'findMapping' | 'listItems'>, onProgress?: (p: number) => void) {
  const ocr = await recognize(photo, { onProgress })
  const receipt = parseReceipt(ocr.lines)
  return { ocrText: ocr.text, review: await reviewFor(receipt, ds), lowQuality: receipt.quality < QUALITY_THRESHOLD }
}
