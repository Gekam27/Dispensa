import { expect, test } from 'vitest'
import { FIXTURES } from './fixtures'
import { memorySource } from '../../../data/memorySource'
import { parseReceipt } from './parse'
import { reviewFor } from './index'
import { acceptMismatch, addLine, confirmSuggestions, deleteLine, editLine, setChain, setItem, toSave, type ReviewState } from './review'

const text = () => FIXTURES.rema
const id = (st: ReviewState, re: RegExp) => st.receipt.lines.find((l) => re.test(l.name))!.id

test('scontrino nuovo: proposte da controllare, si salva dopo "Conferma tutte"', async () => {
  const st = await reviewFor(parseReceipt(text()), memorySource())
  expect(st.toCheck).toHaveLength(4)
  expect(st.canSave).toBe(true) // ogni articolo ha una proposta
  const done = confirmSuggestions(st)
  expect(done.toCheck).toHaveLength(0)
})

test('articolo sconosciuto blocca il salvataggio finché non si sceglie la voce', async () => {
  let st = await reviewFor(parseReceipt('REMA 1000\nXQZW BLORP 12,00\nTOTALT 12,00\n01.12.2026'), memorySource())
  expect(st.blockers).toContain('1 articolo senza voce')
  st = setItem(st, st.receipt.lines[0].id, { itemId: 'i1' })
  expect(st.canSave).toBe(true)
})

test('correggere un importo ricalcola totali e differenza', async () => {
  let st = await reviewFor(parseReceipt(text().replace('32,90', '23,90')), memorySource())
  expect(st.blockers.some((b) => /Differenza/.test(b))).toBe(true)
  st = editLine(st, id(st, /JASMINRIS/), { amount: 32.9 })
  expect(st.receipt.totalMatches).toBe(true)
  expect(st.receipt.spend).toBe(116.28)
  expect(st.receipt.lines.find((l) => /JASMINRIS/.test(l.name))!.discount).toBe(-3.29)
})

test('quantità ricalcola l\'importo; diventare sconto lo rende negativo', async () => {
  let st = await reviewFor(parseReceipt(text()), memorySource())
  st = editLine(st, id(st, /COCA/), { qty: 3 })
  expect(st.receipt.lines.find((l) => /COCA/.test(l.name))!.amount).toBe(38.7)
  st = editLine(st, id(st, /^PANT$/), { kind: 'discount' })
  expect(st.receipt.lines.find((l) => l.name === 'PANT')!.amount).toBe(-6)
})

test('togliere e aggiungere righe', async () => {
  let st = await reviewFor(parseReceipt(text()), memorySource())
  const before = st.receipt.computedTotal
  st = deleteLine(st, id(st, /JASMINRIS/))
  expect(st.receipt.lines.find((l) => l.kind === 'discount')!.flags).toContain('discount_without_item')
  st = addLine(st, { name: 'MELK 1L', amount: 21.9 })
  expect(st.receipt.computedTotal).toBe(Math.round((before - 32.9 + 21.9) * 100) / 100)
  expect(st.items[st.receipt.lines.at(-1)!.id]).toBeTruthy()
})

test('accetta differenza, scegli catena', async () => {
  let st = await reviewFor(parseReceipt('Butikk\nMELK 21,90\nTOTALT 30,00\n01.12.2026'), memorySource())
  st = setItem(st, st.receipt.lines[0].id, { itemId: 'i1' })
  expect(st.blockers).toHaveLength(2)
  st = setChain(acceptMismatch(st), 'bunnpris')
  expect(st.canSave).toBe(true)
})

test('salvataggio: sconto dentro la riga, pant a parte, buono vuoti in receipts.pant', async () => {
  const ds = memorySource()
  const st = await reviewFor(parseReceipt(text()), ds)
  const ids = Object.fromEntries(st.receipt.lines.map((l) => [l.id, l.kind === 'item' ? 'i1' : null]))
  const { receipt, lines } = toSave(st, ids)
  expect(receipt).toMatchObject({ chain_id: 'rema', total: 110.28, pant: 12, source: 'scan', status: 'confirmed' })
  expect(lines).toHaveLength(5) // 4 articoli + 1 pant, lo sconto è dentro il riso
  expect(lines.find((l) => /JASMINRIS/.test(l.raw_name))).toMatchObject({ line_total: 29.61, discount: 3.29, unit_size: 1, unit: 'kg' })
  expect(lines.find((l) => /BANANER/.test(l.raw_name))).toMatchObject({ quantity: 0.842, unit: 'kg', unit_size: null })
  expect(lines.find((l) => /COCA/.test(l.raw_name))).toMatchObject({ quantity: 2, unit_size: 1.5, unit: 'l' })
  expect(lines.find((l) => l.is_pant)).toMatchObject({ line_total: 6, item_id: null })
  // somma righe = totale pagato + buono vuoti
  expect(Math.round(lines.reduce((s, l) => s + l.line_total, 0) * 100) / 100).toBe(110.28 + 12)
  const saved = await ds.saveReceipt(receipt, lines)
  expect(saved.total).toBe(110.28)
})
