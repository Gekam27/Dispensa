import { expect, test } from 'vitest'
import type { Item, ItemMapping } from '../../../data/types'
import { productWords, similarity, suggestItem, withLearnedTerm } from './mapping'

const item = (id: string, name: string, search_terms: string[] = []): Item =>
  ({ id, user_id: 'u', name, category_id: null, unit: 'kg', search_terms, archived: false, created_at: '' })
const mapping = (item_id: string): ItemMapping =>
  ({ id: 'm', user_id: 'u', chain_id: 'rema', raw_key: 'X', item_id, product_id: null, unit_size: null, unit: null, times_used: 1, updated_at: '' })

test('productWords toglie marche, formati, IVA', () => {
  expect(productWords('REMA KJØTTDEIG 400G 14%')).toBe('kjøttdeig')
  expect(productWords('COCA C0LA 1,5L')).toBe('coca cola')
  expect(productWords('First Price Jasminris 1KG')).toBe('jasminris')
})

test('dizionario: voce da creare se non esiste, esistente se c\'è', () => {
  const s = suggestItem('KJØTTDEIG 400G', null, [])
  expect(s.newItem).toEqual({ name: 'Macinato', category_id: 'carne', unit: 'kg' })
  expect([s.source, s.needsConfirmation]).toEqual(['keyword', true])
  const macinato = item('i1', 'Macinato')
  expect(suggestItem('KJOTTDEIG 400G', null, [macinato]).itemId).toBe('i1') // ø persa dall'OCR
  expect(suggestItem('KYLLINGFILET 1KG', null, []).newItem?.name).toBe('Pollo')
  expect(suggestItem('REMA JASMINRIS 1KG', null, []).newItem?.name).toBe('Riso')
  expect(suggestItem('TOALETTPAPIR 8PK', null, []).newItem?.name).toBe('Carta igienica')
  expect(suggestItem('LYSPÆRE LED E27', null, []).newItem?.name).toBe('Lampadine')
  expect(suggestItem('GULR0TTER 1KG', null, []).newItem?.name).toBe('Carote')
  expect(suggestItem('XYZQW', null, []).source).toBe('none')
})

test('abbinamento ricordato vince e non chiede conferma', () => {
  const s = suggestItem('GILDE KARBONADE 400G', mapping('i9'), [item('i9', 'Macinato magro')])
  expect([s.itemId, s.source, s.needsConfirmation]).toEqual(['i9', 'remembered', false])
  // voce archiviata: l'abbinamento non vale più
  expect(suggestItem('GILDE KARBONADE 400G', mapping('i9'), [{ ...item('i9', 'x'), archived: true }]).source).not.toBe('remembered')
})

test('parole imparate: valgono in ogni catena e reggono gli errori OCR', () => {
  const it = item('i9', 'Macinato magro', ['karbonade'])
  expect(suggestItem('GILDE KARBONADE 400G', null, [it])).toMatchObject({ itemId: 'i9', source: 'learned', needsConfirmation: false })
  expect(suggestItem('GILDE KARB0NADF 400G', null, [it])).toMatchObject({ itemId: 'i9', source: 'fuzzy', needsConfirmation: true })
  expect(withLearnedTerm(it, 'GILDE KARBONADE 400G')).toBeNull()
  expect(withLearnedTerm(it, 'KARBONADEDEIG 5%')).toEqual(['karbonade', 'karbonadedeig'])
})

test('similarity', () => {
  expect(similarity('melk', 'melk')).toBe(1)
  expect(similarity('kjottdeig', 'kjøttdeig')).toBe(1)
  expect(similarity('melk', 'laks')).toBeLessThan(0.3)
})
