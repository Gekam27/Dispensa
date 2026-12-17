// Salvataggio di uno scontrino corretto: crea le voci nuove, ricorda gli abbinamenti, salva scontrino e foto.
import type { DataSource } from '../../data/source'
import type { Item, Receipt } from '../../data/types'
import { parseSize } from '../../domain/units'
import { mappingKey, toSave, withLearnedTerm, type Example, type ReviewState } from './engine'
import { learnFrom } from './learning'
import { linkReceipt } from '../soldi/link'

export async function saveReview(ds: DataSource, state: ReviewState, photo: Blob | null, ocrText: string | null): Promise<Receipt> {
  const items = await ds.listItems()
  const byName = new Map(items.map((i) => [i.name.toLowerCase(), i]))
  const itemIds: Record<string, string | null> = {}
  const touched = new Map<string, Item>()

  for (const line of state.receipt.lines) {
    if (line.kind !== 'item') continue
    const s = state.items[line.id]
    let item: Item | undefined = s?.itemId ? items.find((i) => i.id === s.itemId) ?? touched.get(s.itemId) : undefined
    if (!item && s?.newItem) {
      item = byName.get(s.newItem.name.toLowerCase())
      if (!item) {
        item = await ds.saveItem({ ...s.newItem, search_terms: [], archived: false })
        byName.set(item.name.toLowerCase(), item)
      }
    }
    itemIds[line.id] = item?.id ?? null
    if (!item) continue
    // Impara: le parole del prodotto vanno nella voce (vale in ogni catena), l'abbinamento esatto in item_mappings.
    const current = touched.get(item.id) ?? item
    const terms = withLearnedTerm(current, line.name)
    if (terms) touched.set(item.id, { ...current, search_terms: terms })
    const size = parseSize(line.name)
    await ds.saveMapping({
      chain_id: state.receipt.chainId, raw_key: mappingKey(line.name), item_id: item.id, product_id: null,
      unit_size: size?.size ?? null, unit: size?.unit ?? null,
    })
  }
  for (const it of touched.values()) {
    const { user_id: _u, created_at: _c, ...rest } = it
    await ds.saveItem(rest)
  }

  const { receipt, lines } = toSave(state, itemIds, { ocr_text: ocrText })
  const saved = await ds.saveReceipt(receipt, lines)
  // Scheda Soldi: se il pagamento Apple Pay della stessa spesa è già arrivato, si abbinano (niente doppio conteggio).
  await linkReceipt(ds, saved)
  // Il modello che impara riceve subito le righe confermate (anche le correzioni alle sue proposte).
  learnFrom(state.receipt.lines.flatMap((l): Example[] => (l.kind === 'item' && itemIds[l.id]
    ? [{ name: l.name, itemId: itemIds[l.id]!, chainId: state.receipt.chainId, at: saved.purchased_at }] : [])))
  if (photo) {
    // La foto è utile ma non indispensabile: se il caricamento fallisce lo scontrino resta salvato.
    try {
      await ds.uploadReceiptPhoto(saved.id, await shrinkPhoto(photo))
    } catch {
      /* offline o bucket non pronto */
    }
  }
  return saved
}

/**
 * JPEG da ~1400 px (qualche centinaio di kB invece dei 3-8 MB della fotocamera):
 * basta per rileggere lo scontrino e il bucket gratuito di Supabase dura molto di più.
 */
export async function shrinkPhoto(photo: Blob, maxSide = 1400, quality = 0.75): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return photo
  try {
    const bmp = await createImageBitmap(photo)
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality))
    return out && out.size < photo.size ? out : photo
  } catch {
    return photo
  }
}
