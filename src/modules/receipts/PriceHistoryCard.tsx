import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import type { ImportResult, Report } from '../../domain/prices/priceHistory'
import { invalidateDashboard } from '../dashboard/useDashboard'

/**
 * Prezzi dal resoconto dei vecchi scontrini (ago–dic 2026, Trondheim), oppure da un altro file
 * nello stesso formato: diventano i prezzi di partenza per voce e catena.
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

  const bundled = () => import('../../domain/prices/storico/scontrini-trondheim-2026.md?raw').then((m) => m.default)

  return (
    <details className="card">
      <summary><b>Prezzi dai tuoi vecchi scontrini</b></summary>
      <div className="stack" style={{ marginTop: 8 }}>
        <p className="small">
          Il resoconto dei tuoi scontrini da agosto a dicembre 2026 (Rema, Kiwi, Bunnpris, Coop, Meny…) diventa il
          punto di partenza dei prezzi: per ogni voce e catena il prezzo pieno che hai pagato, e i nomi sugli scontrini
          vengono riconosciuti subito alla prossima scansione. Non aggiunge spese: sono solo prezzi.
        </p>
        <button className="btn btn-primary" disabled={busy} onClick={() => run(bundled)}>
          {busy ? 'Carico…' : 'Carica il resoconto agosto–dicembre 2026'}
        </button>
        <label className="btn">
          📂 Un altro resoconto (.md, stesso formato)
          <input type="file" accept=".md,.txt,text/markdown,text/plain" hidden disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) run(() => f.text()) }} />
        </label>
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
