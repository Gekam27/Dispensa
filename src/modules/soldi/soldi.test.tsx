import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { soldiModule } from '.'
import { dashboardModule } from '../dashboard'
import { getData } from '../../data'
import { memorySource } from '../../data/memorySource'
import { linkReceipt } from './link'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      {[...soldiModule.routes, ...dashboardModule.routes].map((r) => <Route key={r.path} path={'/' + r.path} element={r.element} />)}
    </Routes>
  </MemoryRouter>,
)

afterEach(cleanup)

describe('Soldi (dati demo)', () => {
  it('quanto resta del mese, buste, da sistemare e movimenti', async () => {
    at('/soldi')
    expect(await screen.findByText('Restano')).toBeInTheDocument()
    expect(screen.getByText('Buste del mese')).toBeInTheDocument()
    expect(screen.getByText('Da sistemare')).toBeInTheDocument()
    expect(screen.getByText('Movimenti')).toBeInTheDocument()
    // un rimborso in verde con il +
    expect(screen.getByText('+499,00 kr')).toBeInTheDocument()
    // lo scontrino abbinato al pagamento: etichetta, e conta una volta sola
    expect(screen.getAllByText('✓ scontrino').length).toBeGreaterThan(0)
  })

  it('correzione della categoria in un tocco, con "anche le prossime volte"', async () => {
    at('/soldi')
    const fix = await screen.findByRole('region', { name: /Da sistemare/ })
    fireEvent.click(within(fix).getByText('Studentersamfundet'))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByLabelText(/Anche le prossime volte/)).toBeChecked()
    fireEvent.click(within(sheet).getByText('Svago'))
    await expect.poll(() => screen.queryByRole('dialog')).toBeNull()
    const ds = await getData()
    expect((await ds.listMerchantRules()).map((r) => [r.merchant_key, r.category])).toContainEqual(['studentersamfundet', 'svago'])
    expect((await ds.listPayments()).find((p) => p.merchant === 'Studentersamfundet')).toMatchObject({ category: 'svago', status: 'ok' })
  })

  it('importo in valuta: si scrive in corone e torna nei totali', async () => {
    at('/soldi')
    const fix = await screen.findByRole('region', { name: /Da sistemare/ })
    fireEvent.click(within(fix).getByText('Ryanair'))
    const sheet = await screen.findByRole('dialog')
    fireEvent.change(within(sheet).getByLabelText('Importo in corone'), { target: { value: '289,90' } })
    fireEvent.click(within(sheet).getByText('Salva importo'))
    await expect.poll(async () => (await (await getData()).listPayments()).find((p) => p.merchant === 'Ryanair')?.amount_nok).toBe(289.9)
  })

  it('Andamento: le vecchie Statistiche dentro Soldi, e /statistiche ci porta', async () => {
    at('/statistiche')
    expect(await screen.findByText('Dove sono andati')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Andamento' })).toHaveClass('active')
  })

  it('aggiunta a mano precompilata dal link "Non arrivato a Dispensa"', async () => {
    at('/soldi/nuovo?a=' + encodeURIComponent('312,50 kr') + '&m=' + encodeURIComponent('REMA 1000'))
    expect(await screen.findByDisplayValue('312,50 kr')).toBeInTheDocument()
    expect(screen.getByDisplayValue('REMA 1000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Spesa/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByText('Salva la spesa'))
    await expect.poll(async () => (await (await getData()).listPayments()).some((p) => p.source === 'manual' && p.amount_nok === 312.5 && p.chain_id === 'rema')).toBe(true)
  })
})

describe('Collega pagamenti automatici', () => {
  it('crea la chiave (una volta), mostra indirizzo e campi del Comando, prova e revoca', async () => {
    at('/soldi/collega')
    fireEvent.click(await screen.findByText('Crea la chiave'))
    const key = await screen.findByText(/^dsp_[0-9a-f]{64}$/)
    expect(screen.getByText(/rest\/v1\/rpc\/ingest_payment$/)).toBeInTheDocument()
    for (const f of ['chiave', 'importo', 'esercente', 'carta', 'quando']) expect(screen.getByText(f, { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByText(/Solo Apple Pay/)).toBeInTheDocument()
    expect(screen.getByText('Cosa riceve Dispensa')).toBeInTheDocument()
    // niente gergo tecnico nel testo
    expect(document.body.textContent).not.toMatch(/\btoken\b|\bAPI\b|\bRPC\b/)
    fireEvent.click(screen.getByText('Manda una spesa di prova'))
    expect(await screen.findByText(/Arrivata ✓/)).toBeInTheDocument()
    const ds = await getData()
    expect((await ds.listPayments()).some((p) => p.merchant === 'Prova Dispensa')).toBe(true)
    expect(key.textContent).toBeTruthy()
    const revokes = screen.getAllByText('Revoca')
    fireEvent.click(revokes[0])
    fireEvent.click(screen.getByText('Sì, revoca'))
    expect(await screen.findByText(/revocata il/)).toBeInTheDocument()
  })
})

describe('abbinamento dopo il salvataggio dello scontrino', () => {
  it('un solo pagamento possibile: si aggancia; due: scegli tu', async () => {
    const ds = memorySource()
    const at0 = new Date(Date.now() - 3_600_000).toISOString()
    const p = await ds.addPayment({ merchant: 'REMA 1000 MOHOLT', amount_nok: 312.5, paid_at: at0, status: 'new' })
    const r = await ds.saveReceipt({ chain_id: 'rema', purchased_at: at0, total: 312.5 }, [])
    expect(await linkReceipt(ds, r)).toBe('linked')
    expect((await ds.listPayments()).find((x) => x.id === p.id)?.receipt_id).toBe(r.id)
    await ds.addPayment({ merchant: 'KIWI', amount_nok: 80, paid_at: at0 })
    await ds.addPayment({ merchant: 'KIWI LADE', amount_nok: 80.5, paid_at: at0 })
    const r2 = await ds.saveReceipt({ chain_id: 'kiwi', purchased_at: at0, total: 80 }, [])
    expect(await linkReceipt(ds, r2)).toBe('choose')
  })
})
