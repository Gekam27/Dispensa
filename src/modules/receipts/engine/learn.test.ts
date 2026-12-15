import { expect, test } from 'vitest'
import type { Item } from '../../../data/types'
import { LineLearner, type Example } from './learn'
import { suggestItem } from './mapping'
import { semanticSuggest, semanticTargets, type Embedder } from './semantic'

const item = (id: string, name: string, search_terms: string[] = []): Item =>
  ({ id, user_id: 'u', name, category_id: null, unit: 'kg', search_terms, archived: false, created_at: '' })
const ex = (name: string, itemId: string, at = '2026-11-01', chainId = 'rema-1000'): Example => ({ name, itemId, at, chainId })

const HISTORY: Example[] = [
  ex('KYLLINGFILET 400G', 'pollo'), ex('REMA KYLLINGLÅR 1KG', 'pollo'), ex('KJØTTDEIG 400G', 'macinato'),
  ex('KARBONADEDEIG 400G', 'macinato'), ex('JASMINRIS 1KG', 'riso'), ex('TINE LETTMELK 1L', 'latte'),
  ex('Q MELK HELMELK 1L', 'latte'), ex('GRANDIOSA ORIGINAL', 'pizza'), ex('SJAMPINJONG 250G', 'funghi'),
]

test('riconosce abbreviazioni mai viste delle righe confermate', () => {
  const m = LineLearner.build(HISTORY)
  expect(m.predict('KYLL.FILET 2PK', 'kiwi')?.itemId).toBe('pollo')
  expect(m.predict('KJ.DEIG 14% 400G')?.itemId).toBe('macinato')
  expect(m.predict('SJAMPINJONG BRUN 250G')?.itemId).toBe('funghi')
  expect(m.predict('LETTMELK 1,75L')?.itemId).toBe('latte')
})

test('niente proposta per righe che non somigliano a niente', () => {
  const m = LineLearner.build(HISTORY)
  expect(m.predict('VASKEMIDDEL COLOR')).toBeNull()
  expect(LineLearner.build([]).predict('KYLLINGFILET')).toBeNull()
})

test('la correzione più recente vince sulle stesse parole', () => {
  const m = LineLearner.build([...HISTORY, ex('GRANDIOSA ORIGINAL', 'pizza'), ex('GRANDIOSA ORIGINAL 575G', 'surgelati', '2026-12-10')])
  expect(m.predict('GRANDIOSA ORIGINAL')?.itemId).toBe('surgelati')
})

test('suggestItem usa il modello quando dizionario e parole confermate non bastano', () => {
  const items = [item('pollo', 'Pollo'), item('funghi', 'Funghi'), item('pizza', 'Pizza surgelata')]
  const m = LineLearner.build(HISTORY)
  const s = suggestItem('SJAMPINJONG BRUN 250G', null, items, m.predict('SJAMPINJONG BRUN 250G'))
  expect([s.itemId, s.source]).toEqual(['funghi', 'model'])
  expect(s.like).toBe('SJAMPINJONG 250G')
  // voce archiviata: il modello non la propone
  const archived = [{ ...items[1], archived: true }]
  expect(suggestItem('SJAMPINJONG BRUN', null, archived, m.predict('SJAMPINJONG BRUN')).source).not.toBe('model')
  // abbinamento ricordato resta in testa
  expect(suggestItem('KYLL.FILET', { item_id: 'pizza' } as never, items, m.predict('KYLL.FILET')).itemId).toBe('pizza')
})

test('quasi identica e senza concorrenti: non serve confermare', () => {
  const m = LineLearner.build([...HISTORY, ex('GRANDIOSA ORIGINAL', 'pizza'), ex('GRANDIOSA ORIGINAL', 'pizza')])
  const s = suggestItem('GRANDIOSA ORIGINAL 575G', null, [item('pizza', 'Pizza surgelata')], m.predict('GRANDIOSA ORIGINAL 575G'))
  expect([s.source, s.needsConfirmation]).toEqual(['model', false])
})

/** Finto modello: un vettore per "concetto", riconosciuto da parole chiave in qualunque lingua. */
const CONCEPTS: Record<string, string[]> = { funghi: ['funghi', 'sjampinjong', 'sopp'], sapone: ['sapone', 'zalo', 'oppvask'], latte: ['latte', 'melk'] }
const fake: Embedder = {
  async embed(texts) {
    return texts.map((t) => {
      const v = Object.values(CONCEPTS).map((kws) => (kws.some((k) => t.toLowerCase().includes(k)) ? 1 : 0))
      const n = Math.hypot(...v)
      return n ? v.map((x) => x / n) : v.map(() => 0)
    })
  },
}

test('per significato: righe senza parole in comune trovano la voce, il resto resta senza', async () => {
  const items = [item('f', 'Funghi'), item('l', 'Latte', ['lettmelk'])]
  const targets = semanticTargets(items)
  expect(targets.find((t) => t.itemId === 'f')?.text).toContain('sopp') // parole del dizionario incluse
  const cache = new Map<string, number[]>()
  const out = await semanticSuggest(['SJAMPINJONG HEL', 'BATTERI AA', ''], targets, fake, cache)
  expect(out[0]).toMatchObject({ itemId: 'f', source: 'semantic', needsConfirmation: true })
  expect(out[1]).toBeNull()
  expect(out[2]).toBeNull()
  expect(cache.size).toBeGreaterThan(0)
})

test('per significato: voce del dizionario non ancora creata diventa "nuova"', async () => {
  const out = await semanticSuggest(['ZALO ULTRA'], semanticTargets([]), fake)
  expect(out[0]?.newItem?.name).toBe('Detersivo piatti')
})
