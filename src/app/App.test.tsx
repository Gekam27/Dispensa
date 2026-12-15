import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('parte in modalità demo con le schede dei moduli', async () => {
    render(<App />)
    expect(await screen.findByText('al giorno')).toBeInTheDocument()
    expect(screen.getByText(/fino al Lånekassen di/)).toBeInTheDocument()
    for (const t of ['Scontrini', 'Prezzi', 'Statistiche', 'Altro']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(screen.getByText('🔮 Scontrino previsto')).toBeInTheDocument()
  })
})
