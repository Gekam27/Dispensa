import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { getData } from '../../data'
import { parseReceipt, readWithGemini, reviewFor, scanReceipt, type ReviewState } from './engine'
import { ReviewScreen } from './ReviewScreen'
import { saveReview } from './save'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { getGeminiKey, setGeminiKey } from './geminiKey'
import { enqueuePhoto, enqueueReviewed, getQueued, isOfflineError, removeQueued } from './queue'
import './receipts.css'

type Phase =
  | { kind: 'pick' }
  | { kind: 'reading'; progress: number; what: string }
  | { kind: 'review'; state: ReviewState; lowQuality: boolean }
  | { kind: 'saving' }

/** #/scontrini/nuovo: foto → lettura → correzione → salvataggio. */
export function ScanPage() {
  const nav = useNavigate()
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const [geminiKey, setKey] = useState(getGeminiKey)
  const photo = useRef<Blob | null>(null)
  const [hasPhoto, setHasPhoto] = useState(false)
  const ocrText = useRef<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const later = useRef<HTMLInputElement>(null)
  const [params] = useSearchParams()
  const queueId = params.get('coda')
  const [queuedNote, setQueuedNote] = useState<string | null>(null)

  useEffect(() => () => {
    // libera il worker OCR (decine di MB) quando si esce dalla pagina
    void import('./engine').then((m) => m.terminateWorker())
  }, [])

  // #/scontrini/nuovo?coda=<id>: legge una foto rimasta in coda.
  useEffect(() => {
    if (!queueId) return
    void getQueued(queueId).then((e) => {
      if (e?.kind === 'photo') void onPhoto(e.photo)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueId])

  async function onLater(file: File | undefined) {
    if (!file) return
    await enqueuePhoto(file)
    setQueuedNote('Foto messa in coda: la trovi in Scontrini, da leggere quando vuoi.')
  }

  async function onPhoto(file: Blob | undefined) {
    if (!file) return
    photo.current = file
    setHasPhoto(true)
    setError(null)
    setPhase({ kind: 'reading', progress: 0, what: 'Leggo lo scontrino…' })
    try {
      const ds = await getData()
      const r = await scanReceipt(file, ds, (p) => setPhase({ kind: 'reading', progress: p, what: 'Leggo lo scontrino…' }))
      ocrText.current = r.ocrText
      setPhase({ kind: 'review', state: r.review, lowQuality: r.lowQuality })
    } catch (e) {
      if (isOfflineError(e) && !queueId) {
        // Senza rete la prima volta mancano i dati OCR: la foto aspetta in coda.
        await enqueuePhoto(file)
        setQueuedNote('Senza rete non riesco a leggerla adesso: la foto è in coda in Scontrini.')
      } else {
        setError(`Lettura non riuscita: ${(e as Error).message}`)
      }
      setPhase({ kind: 'pick' })
    }
  }

  async function retryWithGemini() {
    if (!photo.current) return
    setError(null)
    const prev = phase
    setPhase({ kind: 'reading', progress: 0.5, what: 'Lo faccio leggere a Gemini…' })
    try {
      const receipt = await readWithGemini(photo.current, { apiKey: geminiKey })
      setPhase({ kind: 'review', state: await reviewFor(receipt, await getData()), lowQuality: false })
    } catch (e) {
      setError((e as Error).message)
      setPhase(prev)
    }
  }

  async function manual() {
    photo.current = null
    setHasPhoto(false)
    const now = new Date()
    // data locale (Oslo), non UTC: dopo mezzanotte toISOString() dava il giorno prima
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const receipt = { ...parseReceipt(''), date: today, source: 'manual' as const }
    setPhase({ kind: 'review', state: await reviewFor(receipt, await getData()), lowQuality: false })
  }

  async function save(state: ReviewState) {
    setPhase({ kind: 'saving' })
    try {
      await saveReview(await getData(), state, photo.current, ocrText.current)
      invalidateDashboard()
      if (queueId) await removeQueued(queueId)
      nav('/scontrini')
    } catch (e) {
      if (isOfflineError(e)) {
        // Niente rete: lo scontrino corretto parte da solo quando torna la connessione.
        await enqueueReviewed(state, photo.current, ocrText.current)
        if (queueId) await removeQueued(queueId)
        nav('/scontrini')
        return
      }
      setError(`Salvataggio non riuscito: ${(e as Error).message}`)
      setPhase({ kind: 'review', state, lowQuality: false })
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <h1>Nuovo scontrino</h1>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {queuedNote && <p className="card small" role="status">{queuedNote}</p>}

      {phase.kind === 'pick' && (
        <div className="stack">
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <button className="btn btn-primary btn-block" onClick={() => input.current?.click()}>📷 Fotografa lo scontrino</button>
          <input ref={later} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onLater(e.target.files?.[0])} />
          <button className="btn btn-block" onClick={() => later.current?.click()}>⏳ Scatta ora, leggi dopo</button>
          <button className="btn btn-block" onClick={manual}>Inserisci a mano</button>
          <Link className="btn btn-block" to="/scontrini/importa">📂 Importa da file (Trumf, Coop, Æ)</Link>
          <p className="muted small">
            La lettura avviene sul telefono: la foto non va a nessun servizio esterno. La prima volta scarica circa 10 MB di dati OCR.
            Consiglio: scontrino steso, tutta la larghezza nella foto, buona luce.
          </p>
          <details className="card">
            <summary>Riserva Gemini (facoltativa)</summary>
            <div className="stack">
              <p className="muted small">
                Se la lettura locale sbaglia molto puoi farla rifare a Gemini (piano gratuito, la tua chiave da aistudio.google.com).
                Sul piano gratuito Google può usare le foto per migliorare i suoi modelli.
              </p>
              <label className="field">
                Chiave API Gemini
                <input type="password" autoComplete="off" value={geminiKey} onChange={(e) => { setKey(e.target.value); setGeminiKey(e.target.value) }} />
              </label>
            </div>
          </details>
        </div>
      )}

      {phase.kind === 'reading' && (
        <div className="card stack" aria-live="polite">
          <p>{phase.what}</p>
          <div className="bar"><span style={{ width: `${Math.round(phase.progress * 100)}%` }} /></div>
        </div>
      )}

      {phase.kind === 'review' && (
        <ReviewScreen
          initial={phase.state}
          lowQuality={phase.lowQuality}
          canUseGemini={Boolean(geminiKey && hasPhoto)}
          onRetryGemini={retryWithGemini}
          onSave={save}
          onCancel={() => setPhase({ kind: 'pick' })}
        />
      )}

      {phase.kind === 'saving' && <p className="muted">Salvo…</p>}
    </section>
  )
}
