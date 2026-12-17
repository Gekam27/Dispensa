import { describe, expect, it } from 'vitest'
import { filterOptions } from './searchMatch'

const opts = [
  { id: '1', label: 'Pollo' }, { id: '2', label: 'Anguria' }, { id: '3', label: 'Ananas' },
  { id: '4', label: 'Pane' }, { id: '5', label: 'Latte di mandorla' }, { id: '6', label: 'Macinato', keywords: ['kjøttdeig'] },
  { id: '7', label: 'Caffè' },
]
const labels = (q: string) => filterOptions(opts, q).map((o) => o.label)

describe('filterOptions', () => {
  it('"an" mostra prima i nomi che iniziano così', () => {
    expect(labels('an').slice(0, 2)).toEqual(['Ananas', 'Anguria'])
    expect(labels('an')).toContain('Pane')
  })
  it('trova le parole dentro il nome, senza accenti e per parole chiave', () => {
    expect(labels('mand')).toEqual(['Latte di mandorla'])
    expect(labels('caffe')).toEqual(['Caffè'])
    expect(labels('kjøtt')).toEqual(['Macinato'])
  })
  it('senza testo restano tutte', () => {
    expect(labels('  ')).toHaveLength(opts.length)
  })
})
