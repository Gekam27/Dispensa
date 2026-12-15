import { expect, test } from 'vitest'
import { parseDigital, receiptKindOf } from './digital'
import { textLinesFromItems, type PdfTextItem } from './pdfText'
import { FIXTURES } from './fixtures'

/** Finto PDF: nome a sinistra, prezzo allineato a destra, come i PDF delle app; pezzi in ordine sparso. */
function fakePdf(text: string): PdfTextItem[] {
  const items: PdfTextItem[] = []
  text.trim().split('\n').forEach((line, row) => {
    const y = 800 - row * 14 + (row % 2 ? 0.6 : 0) // piccoli scarti di altezza come nei PDF veri
    const m = line.match(/^(.*?)\s{2,}(-?\d+,\d{2})$/)
    const parts = m ? [m[1].trim(), m[2]] : [line.trim()]
    parts[0].split(' ').reduce((x, word) => {
      items.push({ str: word, transform: [10, 0, 0, 10, x, y], width: word.length * 5 })
      return x + word.length * 5 + 2.5
    }, 20)
    if (m) items.push({ str: m[2], transform: [10, 0, 0, 10, 260 - m[2].length * 5, y], width: m[2].length * 5 })
  })
  return items.reverse()
}

test('PDF: i pezzi di testo tornano righe, nome e prezzo separati', () => {
  const lines = textLinesFromItems(fakePdf(FIXTURES.kiwi))
  expect(lines[0]).toBe('KIWI 512 Majorstuen')
  expect(lines).toContain('KYLLINGFILET 1KG  119,00')
  expect(lines).toContain('3 stk x 8,50  25,50')
  expect(lines.length).toBe(FIXTURES.kiwi.trim().split('\n').length)
})

test('PDF digitale Kiwi: stesso risultato dello scontrino di carta, senza righe dubbie', () => {
  const r = parseDigital(textLinesFromItems(fakePdf(FIXTURES.kiwi)))
  expect(r.chainId).toBe('kiwi')
  expect(r.source).toBe('digital')
  expect(r.printedTotal).toBe(232.3)
  expect(r.totalMatches).toBe(true)
  expect(r.lines.filter((l) => l.kind === 'item').map((l) => l.name)).toContain('RUNDSTYKKER GROVE')
  expect(r.lines.every((l) => !l.flags.includes('low_ocr_confidence'))).toBe(true)
})

test('testo condiviso con tabulazioni (app e Comandi Rapidi)', () => {
  const r = parseDigital(FIXTURES.rema.replace(/ {2,}/g, '\t'))
  expect(r.chainId).toBe('rema')
  expect(r.totalMatches).toBe(true)
})

test('tipo di file: MIME, poi estensione', () => {
  expect(receiptKindOf({ type: 'application/pdf' })).toBe('pdf')
  expect(receiptKindOf({ type: 'application/octet-stream', name: 'Kvittering.PDF' })).toBe('pdf')
  expect(receiptKindOf({ type: 'image/png', name: 'Screenshot.png' })).toBe('image')
  expect(receiptKindOf({ type: 'text/plain' })).toBe('text')
  expect(receiptKindOf({ type: 'application/zip', name: 'x.zip' })).toBe('unknown')
})

test('PDF vero (testo estratto da pdf.js da un PDF generato): righe e totale giusti', async () => {
  const { default: items } = await import('./fixtures/kiwi-pdf.json')
  const lines = textLinesFromItems(items as PdfTextItem[])
  expect(lines[2]).toMatch(/^KYLLINGFILET 1KG\s+119,00$/)
  const r = parseDigital(lines)
  expect([r.chainId, r.printedTotal, r.totalMatches]).toEqual(['kiwi', 232.3, true])
})
