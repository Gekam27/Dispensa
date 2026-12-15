import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseSource } from './supabaseSource'

describe('supabaseSource.saveReceipt', () => {
  it('manda scontrino, righe e prezzi in una sola chiamata, con i prezzi legati alle righe', async () => {
    const rpc = vi.fn(async () => ({ data: { id: 'r1', total: '50.00', pant: '0' }, error: null }))
    const ds = supabaseSource({ rpc } as unknown as SupabaseClient)
    const saved = await ds.saveReceipt(
      { chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 50 },
      [{ raw_name: 'KJØTTDEIG 400G', item_id: 'i1', product_id: null, quantity: 1, unit_size: 0.4, unit: 'kg', line_total: 50, is_pant: false }],
    )
    expect(saved.total).toBe(50)
    expect(rpc).toHaveBeenCalledTimes(1)
    const [fn, args] = rpc.mock.calls[0] as unknown as [string, { p_lines: { id: string }[]; p_prices: { receipt_line_id: string; price_per_unit: number }[] }]
    expect(fn).toBe('save_receipt')
    expect(args.p_prices).toHaveLength(1)
    expect(args.p_prices[0].receipt_line_id).toBe(args.p_lines[0].id)
    expect(args.p_prices[0].price_per_unit).toBe(125)
  })
})
