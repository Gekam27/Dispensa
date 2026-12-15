import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { KitchenPage } from './KitchenPage'

describe('KitchenPage', () => {
  it('in demo mostra il menu con i piatti scelti dai cali', async () => {
    render(<MemoryRouter><KitchenPage view="menu" /></MemoryRouter>)
    expect(await screen.findByText('Spesa per il menu')).toBeInTheDocument()
    expect(screen.getByText(/piatti scelti perché/)).toBeInTheDocument()
    expect(screen.getAllByText(/a porzione/).length).toBe(4)
  })
  it('in demo mostra l\'Indice Nonna con i sostituti', async () => {
    render(<MemoryRouter><KitchenPage view="nonna" /></MemoryRouter>)
    expect(await screen.findByText(/Con i sostituti norvegesi/)).toBeInTheDocument()
    expect(screen.getAllByText('Grana Padano').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Segui il prezzo').length).toBeGreaterThan(0)
  })
})
