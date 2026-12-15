import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('parte in modalità demo: Home con scansione, budget e schede dei moduli', async () => {
    render(<App />)
    expect(await screen.findByText(/Scansiona uno scontrino/)).toBeInTheDocument()
    for (const t of ['Scontrini', 'Prezzi', 'Statistiche', 'Altro']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(await screen.findByText(/Budget di/)).toBeInTheDocument()
    expect(screen.getByText('Probabilmente ti serve')).toBeInTheDocument()
  })
})
