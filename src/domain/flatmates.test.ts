import { describe, expect, it } from 'vitest'
import { balances, equalShares, myPart } from './flatmates'

describe('coinquilini', () => {
  it('divide in parti uguali con me', () => {
    expect(equalShares(['a'])).toEqual([{ flatmate_id: 'a', share: 0.5 }])
    expect(equalShares(['a', 'b']).map((s) => s.share)).toEqual([0.3333, 0.3333])
    expect(equalShares([])).toEqual([])
  })
  it('calcola chi deve cosa, solo quote aperte', () => {
    const lines = [
      { id: '1', receipt_id: 'r', raw_name: 'OLJE', line_total: 60 },
      { id: '2', receipt_id: 'r', raw_name: 'TOALETTPAPIR', line_total: 90 },
    ]
    const b = balances(lines, [
      { receipt_line_id: '1', flatmate_id: 'a', share: 0.5, settled_at: null },
      { receipt_line_id: '2', flatmate_id: 'a', share: 0.3333, settled_at: null },
      { receipt_line_id: '2', flatmate_id: 'b', share: 0.3333, settled_at: '2026-12-01' },
    ])
    expect(b.get('a')?.open).toBe(60)
    expect(b.has('b')).toBe(false)
    expect(myPart(90, [{ share: 0.3333 }, { share: 0.3333 }])).toBe(30)
  })
})
