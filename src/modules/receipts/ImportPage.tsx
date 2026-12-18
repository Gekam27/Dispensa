import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type Chain, type Receipt } from '../../data'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { reviewFor } from './engine'
import { PriceHistoryCard } from './PriceHistoryCard'
import { groupReceipts, KNOWN, readImportFile, toParsed, type ImportReceipt } from './importer'
import { saveReview } from './save'
import './receipts.css'
import { Ink } from '../../ui/ink'

const TEMPLATE = `Hei!

Jeg ber om innsyn i og en kopi av personopplysningene dere har om meg, etter personvernforordningen (GDPR) artikkel 15 og 20.

Jeg ønsker særlig hele kjøpshistorikken min / de digitale kvitteringene med alle varelinjer (dato og klokkeslett, butikk, varenavn, antall og beløp), i et maskinlesbart format (CSV eller JSON).

Medlemsnummer / telefonnummer: [fyll inn]

Med vennlig hilsen
[navn]`

const PROGRAMS = [
  { name: 'Trumf', where: 'Kiwi, Meny, Spar, Joker', how: "dall'app Trumf o da trumf.no, sezione Personvern o Kundeservice" },
  { name: 'Coop', where: 'Extra, Prix, Mega, Obs', how: "dall'app Coop o da coop.no, sezione Personvern" },
  { name: 'Æ', where: 'Rema 1000', how: "dall'app Æ, sezione Personvern o Kundeservice" },
]

/** Stesso scontrino già salvato: stessa catena, stesso giorno, stesso totale. */
const isDuplicate = (r: ImportReceipt, chainId: string, existing: Receipt[]) =>
  existing.some((e) => e.chain_id === chainId && Math.abs(e.total - r.total) < 0.01 &&
    new Date(e.purchased_at).toLocaleDateString('sv-SE') === r.date)

/** #/scontrini/importa: guida alla richiesta GDPR e import del file che arriva. */
export function ImportPage() {
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [chains, receipts] = await Promise.all([ds.listChains(), ds.listReceipts()])
    return { chains, receipts }
  }, [])
  const [found, setFound] = useState<{ receipts: ImportReceipt[]; skipped: number; file: string } | null>(null)
  const [storeChain, setStoreChain] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function onFile(f: File | undefined) {
    if (!f) return
    setError(null)
    setDone(null)
    try {
      const { rows, skipped } = readImportFile(await f.text(), f.name)
      setFound({ receipts: groupReceipts(rows), skipped, file: f.name })
      setStoreChain({})
    } catch (e) {
      setFound(null)
      setError((e as Error).message)
    }
  }

  const chainOf = (r: ImportReceipt) => (KNOWN(r.chainId) ? r.chainId : storeChain[r.store.toLowerCase()] ?? '')
  const unknownStores = useMemo(
    () => [...new Map((found?.receipts ?? []).filter((r) => !KNOWN(r.chainId)).map((r) => [r.store.toLowerCase(), r.store])).entries()],
    [found],
  )
  const ready = found && data ? found.receipts.filter((r) => chainOf(r)) : []
  const dupes = data ? ready.filter((r) => isDuplicate(r, chainOf(r), data.receipts)).length : 0

  async function runImport() {
    if (!found || !data) return
    const ds = await getData()
    let saved = 0, skipped = 0
    const todo = ready
    for (const [i, r] of todo.entries()) {
      setProgress(`Importo ${i + 1} di ${todo.length}…`)
      const chainId = chainOf(r)
      if (isDuplicate(r, chainId, data.receipts)) { skipped++; continue }
      const state = await reviewFor(toParsed(r, chainId), ds)
      // Solo abbinamenti sicuri: gli altri restano "non assegnati" e si sistemano dopo dallo storico.
      for (const [id, s] of Object.entries(state.items)) {
        if (s.source === 'fuzzy' || s.source === 'none') state.items[id] = { ...s, itemId: null, newItem: undefined }
      }
      await saveReview(ds, state, null, null)
      saved++
    }
    invalidateDashboard()
    setProgress(null)
    setFound(null)
    setDone(`Importati ${saved} scontrini${skipped ? `, ${skipped} già presenti saltati` : ''}.`)
  }

  async function copy() {
    await navigator.clipboard?.writeText(TEMPLATE)
    setCopied(true)
  }

  const chains = data?.chains ?? []
  return (
    <section className="page">
      <header className="page-head"><h1>Importa scontrini</h1></header>

      <details className="card" open={!found}>
        <summary><b>Come avere tutti i tuoi scontrini (gratis)</b></summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <p className="small">
            Trumf, Coop ed Æ registrano ogni acquisto fatto con la tessera. Per legge (GDPR, art. 15 e 20) devono darti
            una copia gratuita entro un mese. Con quel file Dispensa si riempie in un colpo, senza fotografare niente.
          </p>
          <ol className="small" style={{ margin: 0, paddingLeft: '1.2em' }}>
            {PROGRAMS.map((p) => <li key={p.name}><b>{p.name}</b> ({p.where}): {p.how}.</li>)}
            <li>Manda il testo qui sotto (in norvegese) e aggiungi il numero di tessera o di telefono.</li>
            <li>Quando arriva il file (CSV o JSON), caricalo qui. Un PDF non si può leggere: in quel caso chiedi CSV o JSON.</li>
          </ol>
          <pre className="template" tabIndex={0}>{TEMPLATE}</pre>
          <button className="btn" onClick={copy}>{copied ? 'Copiato' : 'Copia il testo'}</button>
          <p className="muted small">Funziona anche con qualsiasi CSV con una riga per articolo e colonne come data, negozio, prodotto, importo.</p>
        </div>
      </details>

      <label className="btn btn-primary btn-block">
        <Ink name="folder" size={20} /> Scegli il file (CSV o JSON)
        <input type="file" accept=".csv,.json,.txt,text/csv,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p role="status">{done} <Link to="/scontrini">Vai agli scontrini</Link></p>}

      {found && (
        <div className="card stack">
          <h2>{found.file}</h2>
          <p className="small">
            {found.receipts.length} scontrini dal {found.receipts[0]?.date.split('-').reverse().join('/')} al{' '}
            {found.receipts.at(-1)?.date.split('-').reverse().join('/')}, totale{' '}
            {formatNOK(found.receipts.reduce((s, r) => s + r.total, 0))}.
            {found.skipped > 0 && ` ${found.skipped} righe senza data, nome o importo ignorate.`}
          </p>
          {unknownStores.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small">Di questi negozi non riconosco la catena:</p>
              {unknownStores.map(([s, label]) => (
                <label key={s} className="field">{label || '(negozio senza nome)'}
                  <select value={storeChain[s] ?? ''} onChange={(e) => setStoreChain({ ...storeChain, [s]: e.target.value })}>
                    <option value="">Non importare</option>
                    {chains.map((c: Chain) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
          {dupes > 0 && <p className="muted small">{dupes} sono già in Dispensa: li salto.</p>}
          <button className="btn btn-primary" disabled={!ready.length || !!progress} onClick={runImport}>
            {progress ?? `Importa ${ready.length - dupes} scontrini`}
          </button>
        </div>
      )}

      <PriceHistoryCard />
    </section>
  )
}
