import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { getData } from '../../data'
import { Domenica } from './Domenica'
import { VeroSconto } from './VeroSconto'
import { CheckoutCheck } from './CheckoutCheck'
import { dealsFromHistory, typicalWeek } from './deals'

describe('Vero sconto? (demo)', () => {
  it('mostra finti sconti, sconti veri, rincari e confezioni rimpicciolite', async () => {
    render(<MemoryRouter><VeroSconto /></MemoryRouter>)
    expect(await screen.findByText('Finti sconti')).toBeInTheDocument()
    expect(screen.getByText('Sconti veri')).toBeInTheDocument()
    expect(screen.getByText('Più cari del solito')).toBeInTheDocument()
    expect(screen.getByText('Confezioni rimpicciolite')).toBeInTheDocument()
    expect(screen.getAllByText(/Friele/).length).toBeGreaterThan(0)
  })

  it("l'ultimo prezzo vale fino a oggi", () => {
    const deals = dealsFromHistory([
      { product_id: 'p', chain_id: 'rema', day: '2026-09-01', price: 40 },
      { product_id: 'p', chain_id: 'rema', day: '2026-12-10', price: 46 },
    ], '2026-12-15')
    expect(deals[0].analysis).toMatchObject({ verdict: 'rincaro', days: 106 })
  })
})

describe('Controllo cassa (demo)', () => {
  it('segnala la doppia battitura sullo scontrino', async () => {
    const ds = await getData()
    const items = await ds.listItems()
    const pasta = items.find((i) => i.name === 'Pasta')!
    const line = { raw_name: 'SPAGHETTI 1KG', item_id: pasta.id, product_id: null, quantity: 1, unit_size: 1, unit: 'kg' as const, line_total: 24.9, is_pant: false }
    const r = await ds.saveReceipt({ chain_id: 'kiwi', purchased_at: new Date().toISOString(), total: 49.8 }, [line, line])
    const full = (await ds.getReceipt(r.id))!
    render(<CheckoutCheck receipt={full.receipt} lines={full.lines} />)
    expect(await screen.findByText(/battuto due volte/)).toBeInTheDocument()
    await ds.deleteReceipt(r.id)
  })
})

describe('Tassa della domenica (demo)', () => {
  it('calcola la settimana tipo dagli scontrini', () => {
    expect(typicalWeek([
      { item_id: 'a', quantity: 2, unit_size: 1 }, { item_id: 'a', quantity: 2, unit_size: 1 }, { item_id: null, quantity: 1, unit_size: 1 },
    ])).toEqual([{ itemId: 'a', qty: 1 }])
  })

  it('mostra la pagina con i negozi demo', async () => {
    localStorage.clear()
    render(<MemoryRouter><Domenica /></MemoryRouter>)
    expect(await screen.findByText('Tassa della domenica')).toBeInTheDocument()
    expect(await screen.findByText(/comprata adesso|tutto chiuso/)).toBeInTheDocument()
  })
})
