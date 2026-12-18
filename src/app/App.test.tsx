import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('parte in modalità demo: Home con kr al giorno, scansione, budget e schede dei moduli', async () => {
    render(<App />)
    expect((await screen.findAllByText(/al giorno/)).length).toBeGreaterThan(0)
    expect(screen.getByText(/ancora \d+ giorni|ultimo giorno/)).toBeInTheDocument()
    expect(screen.getByText(/Scansiona scontrino/)).toBeInTheDocument()
    expect(screen.getByText('Scontrino previsto')).toBeInTheDocument()
    const tabs = screen.getByRole('navigation', { name: 'Sezioni' })
    expect([...tabs.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Home', 'Prezzi', 'Soldi', 'Statistiche', 'Altro'])
    expect(await screen.findByText(/Spesa di/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Scontrini/ })).toHaveAttribute('href', '#/scontrini')
    // niente scorciatoia doppia per Soldi: c'è già la scheda in basso
    expect(screen.queryByRole('link', { name: /^Soldi.+questo mese/ })).toBeNull()
    expect(screen.getByText('Probabilmente ti serve')).toBeInTheDocument()
    // i grafici della spesa non stanno in Home: sono in Statistiche › Spesa
    expect(screen.queryByText('Dove sono andati')).not.toBeInTheDocument()
  })
})
