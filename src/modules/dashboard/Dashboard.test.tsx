import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { dashboardModule } from '.'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>{dashboardModule.routes.map((r) => <Route key={r.path} path={'/' + r.path} element={r.element} />)}</Routes>
  </MemoryRouter>,
)

describe('dashboard (dati demo)', () => {
  it('mostra budget, suggerimenti e grafico settimanale', async () => {
    at('/statistiche')
    expect(await screen.findByText(/Budget di/)).toBeInTheDocument()
    expect(screen.getByText('Probabilmente ti serve')).toBeInTheDocument()
    expect(screen.getByText('Ultime 8 settimane')).toBeInTheDocument()
  })

  it('spese divise per catena', async () => {
    at('/statistiche/spese')
    expect(await screen.findByText('Dove sono andati')).toBeInTheDocument()
    expect(screen.getAllByText('Rema 1000').length).toBeGreaterThan(0)
  })

  it('dove costa meno una voce', async () => {
    at('/statistiche/prezzi')
    expect(await screen.findByText('Riso')).toBeInTheDocument()
  })
})
