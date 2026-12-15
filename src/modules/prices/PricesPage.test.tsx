import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PricesPage } from './PricesPage'

describe('PricesPage', () => {
  it('mostra dove costa meno e divide la lista in demo', async () => {
    localStorage.clear()
    render(<MemoryRouter><PricesPage /></MemoryRouter>)
    expect(await screen.findByText('Dove costa meno')).toBeInTheDocument()
    const select = screen.getByLabelText('Voce') as HTMLSelectElement
    expect(select.options.length).toBeGreaterThan(1)
    fireEvent.change(select, { target: { value: select.options[1].value } })
    fireEvent.click(screen.getByText('Aggiungi'))
    const card = screen.getByText('Lista della spesa').closest('.card') as HTMLElement
    expect(within(card).getByText('Totale')).toBeInTheDocument()
    expect(within(card).getByText(/negozio/)).toBeInTheDocument()
  })
})
