import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { getData } from '../../data'
import { ReceiptDetail } from '../receipts/ReceiptDetail'
import { FlatmatesPage } from './FlatmatesPage'

describe('coinquilini', () => {
  it('divido una riga dallo scontrino e la ritrovo nel saldo', async () => {
    const ds = await getData()
    await ds.saveFlatmate({ name: 'Sigrid' })
    const r = await ds.saveReceipt({ chain_id: 'rema', purchased_at: new Date().toISOString(), total: 40 },
      [{ raw_name: 'DOPAPIR 8PK', item_id: null, product_id: null, quantity: 1, unit_size: null, unit: null, line_total: 40, is_pant: false }])
    const { unmount } = render(
      <MemoryRouter initialEntries={[`/scontrini/${r.id}`]}>
        <Routes><Route path="/scontrini/:id" element={<ReceiptDetail />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Sigrid' }))
    expect(await screen.findByText(/la tua parte/)).toBeInTheDocument()
    unmount()
    render(<MemoryRouter><FlatmatesPage /></MemoryRouter>)
    expect(await screen.findByText(/ti deve 20,00/)).toBeInTheDocument()
  })
})
