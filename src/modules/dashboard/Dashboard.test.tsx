import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { dashboardModule } from '.'
import { DashView } from './Dashboard'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      {dashboardModule.routes.map((r) => <Route key={r.path} path={'/' + r.path} element={r.element} />)}
      <Route path="/oggi" element={<DashView view="oggi" />} />
      <Route path="/storico" element={<DashView view="storico" />} />
      <Route path="/prezzi" element={<p>pagina prezzi</p>} />
    </Routes>
  </MemoryRouter>,
)

describe('dashboard (dati demo)', () => {
  it('oggi: budget, suggerimenti e grafico settimanale', async () => {
    at('/oggi')
    expect(await screen.findByText(/Budget di/)).toBeInTheDocument()
    expect(screen.getByText('Probabilmente ti serve')).toBeInTheDocument()
    expect(screen.getByText('Ultime 8 settimane')).toBeInTheDocument()
  })

  it('spese divise per catena', async () => {
    at('/statistiche')
    expect(await screen.findByText('Dove sono andati')).toBeInTheDocument()
    expect(screen.getAllByText('Rema 1000').length).toBeGreaterThan(0)
  })

  it('il vecchio indirizzo dei prezzi porta alla scheda Prezzi', async () => {
    at('/statistiche/prezzi')
    expect(await screen.findByText('pagina prezzi')).toBeInTheDocument()
  })

  it('storico: apre uno scontrino e lo cancella dopo conferma', async () => {
    at('/storico')
    const heads = await screen.findAllByRole('button', { expanded: false })
    const before = heads.length
    fireEvent.click(heads[0])
    fireEvent.click(await screen.findByText('Cancella scontrino'))
    fireEvent.click(screen.getByText('Sì, cancella'))
    await expect.poll(() => screen.queryAllByRole('button', { expanded: false }).length).toBe(before - 1)
  })
})
