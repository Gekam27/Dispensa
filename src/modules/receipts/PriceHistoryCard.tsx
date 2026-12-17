import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import type { ImportResult, Report } from '../../domain/prices/priceHistory'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { ExportPricesButton } from '../prices/ExportPricesButton'

/**
 * Prezzi dal resoconto dei vecchi scontrini (.md con una tabella per negozio), caricato dal
 * telefono o dal computer: diventano i prezzi di partenza per voce e catena. Il file resta
 * sul dispositivo e nel tuo database, non nella repo (che è pubblica).
 */
export function PriceHistoryCard() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<(ImportResult & { skippedStores: string[]; rows: number }) | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(load: () => Promise<string>) {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const [{ parsePriceReport, planPriceImport, importPriceHistory }, md, ds] =
        await Promise.all([import('../../domain/prices/priceHistory'), load(), getData()])
      const report: Report = parsePriceReport(md)
      if (!report.rows.length) throw new Error('Nel file non trovo tabelle di prezzi nel formato del resoconto.')
      const chains = new Set((await ds.listChains()).map((c) => c.id))
      const plan = planPriceImport(report, chains)
      const r = await importPriceHistory(ds, plan)
      invalidateDashboard()
      setResult({ ...r, skippedStores: plan.skippedStores, rows: report.rows.length })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="card">
      <summary><b>Prezzi dai tuoi vecchi scontrini</b></summary>
      <div className="stack" style={{ marginTop: 8 }}>
        <p className="small">
          Il resoconto dei tuoi vecchi scontrini (file .md, una tabella per negozio) diventa il
          punto di partenza dei prezzi: per ogni voce e catena il prezzo pieno che hai pagato, e i nomi sugli scontrini
          vengono riconosciuti subito alla prossima scansione. Non aggiunge spese: sono solo prezzi.
        </p>
        <label className="btn btn-primary">
          {busy ? 'Carico…' : '📂 Scegli il resoconto (.md)'}
          {/* Nessun filtro "accept": Safari su Mac non riconosce .md e lo rende grigio. Il contenuto lo controlla il parser. */}
          <input type="file" hidden disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) run(() => f.text()) }} />
        </label>
        <p className="small">
          Copia di sicurezza: <b>Esporta prezzi</b> scarica un .md con l'ultimo prezzo di ogni voce per catena.
          Se perdi i dati, lo ricarichi qui sopra e torna tutto (i doppioni vengono saltati).
        </p>
        <div className="row wrap"><ExportPricesButton /></div>
        {error && <p className="error" role="alert">{error}</p>}
        {result && (
          <p role="status" className="small">
            Fatto: {result.prices} prezzi da {result.rows} righe
            {result.newVoci.length > 0 && `, ${result.newVoci.length} voci nuove`}, {result.mappings} nomi da scontrino ricordati.
            {result.duplicates > 0 && ` ${result.duplicates} doppioni saltati.`}
            {result.withoutPrice > 0 && ` ${result.withoutPrice} righe tenute solo come nome (peso non indicato, o più care di un'altra dello stesso giorno).`}
            {result.skippedStores.length > 0 && ` Saltati ${result.skippedStores.join(', ')}: non sono catene di Dispensa.`}
            {' '}<Link to="/prezzi">Vedi dove costa meno</Link>
          </p>
        )}
      </div>
    </details>
  )
}
