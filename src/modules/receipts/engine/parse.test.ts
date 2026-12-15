import { describe, expect, test } from 'vitest'
import { FIXTURES } from './fixtures'
import { cleanLine, parseReceipt } from './parse'
import { detectChain } from './chains'
import { parseMoney, splitTrailingMoney } from './numbers'

const fx = (n: string) => FIXTURES[n]
const byName = (r: ReturnType<typeof parseReceipt>, re: RegExp) => r.lines.find((l) => re.test(l.name))!

test('importi norvegesi e lettere OCR', () => {
  expect(parseMoney('12,90')).toBe(12.9)
  expect(parseMoney('1 299,00')).toBe(1299)
  expect(parseMoney('12.90')).toBe(12.9)
  expect(parseMoney('-5,00')).toBe(-5)
  expect(parseMoney('5,00-')).toBe(-5)
  expect(parseMoney('39,9O')).toBe(39.9)
  expect(parseMoney('abc')).toBeNull()
  expect(splitTrailingMoney('MELK 1L   21,90')).toEqual({ text: 'MELK 1L', amount: 21.9 })
  expect(splitTrailingMoney('BANANER')).toBeNull()
})

test('cleanLine', () => {
  expect(cleanLine('  ~~ REMA   1000 ')).toBe('REMA 1000')
  expect(cleanLine('-3,29')).toBe('-3,29')
})

test('riconosce le catene (id della tabella chains)', () => {
  expect(detectChain(fx('rema'))).toBe('rema')
  expect(detectChain(fx('kiwi'))).toBe('kiwi')
  expect(detectChain(fx('coop'))).toBe('coop-extra')
  expect(detectChain(fx('meny'))).toBe('meny')
  expect(detectChain(fx('bunnpris'))).toBe('bunnpris')
  expect(detectChain('COOP PRIX Sagene')).toBe('coop-prix')
  expect(detectChain('Coop Mega Storo')).toBe('coop-mega')
  expect(detectChain('Obs Lade')).toBe('obs')
  expect(detectChain('Joker Fjellhamar')).toBe('joker')
  expect(detectChain('EUROSPAR Bryn')).toBe('spar')
  expect(detectChain('Clas Ohlson Storo')).toBe('clas-ohlson')
  expect(detectChain('Coop')).toBe('unknown') // quale Coop? sceglie l'utente
  expect(detectChain('Butikken på hjørnet')).toBe('unknown')
})

describe.each([
  ['rema', 110.28, 4], ['kiwi', 232.3, 5], ['coop', 128.11, 4], ['meny', 288.6, 4], ['bunnpris', 191.4, 3], ['noisy-rema', 88.6, 3],
])('%s', (name, total, items) => {
  test('le righe tornano col totale stampato', () => {
    const r = parseReceipt(fx(name))
    expect(r.printedTotal).toBe(total)
    expect(r.computedTotal).toBe(total)
    expect(r.totalMatches).toBe(true)
    expect(r.lines.filter((l) => l.kind === 'item')).toHaveLength(items)
    expect(r.date).toBeTruthy()
  })
})

test('rema: quantità, peso, sconto, pant e buono vuoti', () => {
  const r = parseReceipt(fx('rema'))
  expect([r.date, r.time]).toEqual(['2026-12-15', '18:22'])
  const cola = byName(r, /COCA/)
  expect([cola.qty, cola.unit, cola.unitPrice, cola.amount]).toEqual([2, 'stk', 12.9, 25.8])
  const bananer = byName(r, /BANANER/)
  expect([bananer.qty, bananer.unit, bananer.unitPrice, bananer.amount]).toEqual([0.842, 'kg', 24.9, 20.97])
  expect(byName(r, /JASMINRIS/).discount).toBe(-3.29)
  const pant = r.lines.find((l) => l.kind === 'pant')!
  expect(pant.amount).toBe(6)
  expect(pant.attachedTo).toBe(cola.id)
  expect(r.pantPaid).toBe(6)
  expect(r.pantReturned).toBe(-12)
  expect(r.spend).toBe(116.28) // il pant non è spesa
})

test('coop: toglie gli EAN, sconto soci, Å BETALE vince su SUM', () => {
  const r = parseReceipt(fx('coop'))
  expect(byName(r, /^XTRA SPAGHETTI/)).toBeTruthy()
  expect(byName(r, /TOALETT/).discount).toBe(-5.49)
  expect(r.printedTotal).toBe(128.11)
})

test('meny: riga quantità prima dell\'articolo', () => {
  const pose = byName(parseReceipt(fx('meny')), /POSE/)
  expect([pose.qty, pose.unitPrice]).toEqual([2, 4.9])
})

test('kiwi: Kiwi Pluss, nome poi quantità', () => {
  const r = parseReceipt(fx('kiwi'))
  expect(byName(r, /KYLLING/).discount).toBe(-11.9)
  expect([byName(r, /RUNDSTYKKER/).qty, byName(r, /RUNDSTYKKER/).amount]).toEqual([3, 25.5])
})

test('bunnpris: "PANT A" è pant, i non alimentari restano', () => {
  const r = parseReceipt(fx('bunnpris'))
  expect(r.pantPaid).toBe(2)
  expect(byName(r, /LADER/)).toBeTruthy()
})

test('OCR sporco: O/0 in prezzi, nomi e TOTALT', () => {
  const r = parseReceipt(fx('noisy-rema'))
  expect(r.chainId).toBe('rema')
  expect(byName(r, /COCA COLA/)).toBeTruthy()
  expect(r.printedTotal).toBe(88.6)
})

test('confidenza OCR bassa: riga segnalata e qualità più bassa', () => {
  const lines = fx('rema').split('\n').map((text) => ({ text, confidence: /KJØTT/.test(text) ? 40 : 90 }))
  const r = parseReceipt(lines)
  expect(byName(r, /KJØTT/).flags).toContain('low_ocr_confidence')
  expect(r.quality).toBeLessThan(parseReceipt(fx('rema')).quality)
})

test('differenza col totale segnalata', () => {
  const r = parseReceipt(fx('rema').replace('32,90', '23,90'))
  expect(r.totalMatches).toBe(false)
  expect(r.warnings.some((w) => /non corrisponde/.test(w))).toBe(true)
})

test('catena forzata', () => {
  expect(parseReceipt('MELK 21,90\nTOTALT 21,90', { chainId: 'kiwi' }).chainId).toBe('kiwi')
})
