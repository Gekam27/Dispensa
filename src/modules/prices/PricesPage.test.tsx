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

describe('Impostazioni prezzi', () => {
  it('salva il valore del tempo e i bonus sul dispositivo', async () => {
    localStorage.clear()
    const { PricePrefsPage } = await import('./PricePrefsPage')
    const { loadPrefs } = await import('./prefs')
    render(<MemoryRouter><PricePrefsPage /></MemoryRouter>)
    const hour = screen.getByLabelText(/un'ora del tuo tempo/i)
    fireEvent.blur(hour, { target: { value: '150' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /^Kiwi Pluss: frutta/ }))
    expect(loadPrefs().hourlyValue).toBe(150)
    expect(loadPrefs().categoryBonuses.find((b) => b.id === 'kiwi-pluss-fv')?.enabled).toBe(true)
    expect(await screen.findByLabelText('Minuti Kiwi')).toBeInTheDocument()
  })
})
