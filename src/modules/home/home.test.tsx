import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { homeModule } from '.'
import { getData } from '../../data'
import { Home } from '../../pages/Home'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<Home />} />
      {homeModule.routes.map((r) => <Route key={r.path} path={'/' + r.path} element={r.element} />)}
    </Routes>
  </MemoryRouter>,
)

afterEach(cleanup)

describe('Home (dati demo)', () => {
  it('spesa fantasma con quanto potevi risparmiare', async () => {
    at('/spesa-fantasma')
    expect(await screen.findByText(/lasciato sul tavolo/)).toBeInTheDocument()
    expect(screen.getByText('Dove perdi di più')).toBeInTheDocument()
  })

  it('riepilogo settimanale a forma di scontrino', async () => {
    at('/riepilogo')
    expect(await screen.findByText('TOTALE')).toBeInTheDocument()
    expect(screen.getByText('Condividi come immagine')).toBeInTheDocument()
  })

  it('salva una previsione e la mostra in Home', async () => {
    at('/previsione')
    const input = await screen.findByLabelText(/Quanto pensi di spendere/)
    fireEvent.change(input, { target: { value: '321' } })
    fireEvent.click(screen.getByText('Salva la previsione'))
    expect(await screen.findByText(/Hai previsto/)).toBeInTheDocument()
    expect(screen.getByText('321 kr')).toBeInTheDocument()
    await (await getData()).saveHomeState({ forecasts: [] })
  })

  it('modalità esami: Home ridotta con la spesa lampo', async () => {
    const ds = await getData()
    await ds.saveHomeState({ exam_until: '2999-01-01' })
    at('/')
    expect(await screen.findByText(/Modalità esami/)).toBeInTheDocument()
    expect(screen.getByText('⚡ Spesa lampo')).toBeInTheDocument()
    expect(screen.queryByText(/La tua settimana/)).toBeNull()
    await ds.saveHomeState({ exam_until: null })
  })
})
