import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PricesPage } from './PricesPage'

describe('PricesPage', () => {
  it('mostra dove costa meno e divide la lista in demo', async () => {
    localStorage.clear()
    render(<MemoryRouter><PricesPage /></MemoryRouter>)
    expect(await screen.findByText('Dove costa meno')).toBeInTheDocument()
    const search = screen.getByRole('combobox', { name: 'Voce' })
    fireEvent.focus(search)
    const all = screen.getAllByRole('option')
    expect(all.length).toBeGreaterThan(1)
    const first = all[0].textContent!.replace(/ \(.*\)$/, '')
    fireEvent.change(search, { target: { value: first.slice(0, 2) } })
    expect(screen.getAllByRole('option')[0]).toHaveTextContent(first.slice(0, 2))
    fireEvent.keyDown(search, { key: 'Enter' })
    fireEvent.click(screen.getByText('Aggiungi'))
    const card = screen.getByText('Lista della spesa').closest('.card') as HTMLElement
    expect(within(card).getByText('Totale')).toBeInTheDocument()
    expect(within(card).getByText(/negozio/)).toBeInTheDocument()
  })
})

describe('Lista della spesa: voci nuove', () => {
  it('crea una voce che non c\'è scrivendola nella ricerca', async () => {
    localStorage.clear()
    render(<MemoryRouter><PricesPage /></MemoryRouter>)
    const search = await screen.findByRole('combobox', { name: 'Voce' })
    fireEvent.focus(search)
    fireEvent.change(search, { target: { value: 'Tahini' } })
    fireEvent.click(screen.getByText('+ Nuova voce «Tahini»'))
    fireEvent.click(screen.getByText('Crea voce'))
    expect(await screen.findByDisplayValue('Tahini (kg)')).toBeInTheDocument()
    fireEvent.click(within(search.closest('.card') as HTMLElement).getByText('Aggiungi'))
    expect(await screen.findByText(/Senza prezzo: Tahini/)).toBeInTheDocument()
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
