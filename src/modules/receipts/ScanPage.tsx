import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getData } from '../../data'
import { parseReceipt, readWithGemini, reviewFor, scanReceipt, type ReviewState } from './engine'
import { ReviewScreen } from './ReviewScreen'
import { saveReview } from './save'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { getGeminiKey, setGeminiKey } from './geminiKey'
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

  useEffect(() => () => {
    // libera il worker OCR (decine di MB) quando si esce dalla pagina
    void import('./engine').then((m) => m.terminateWorker())
  }, [])

  async function onPhoto(file: File | undefined) {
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
      setError(`Lettura non riuscita: ${(e as Error).message}`)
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
      nav('/scontrini')
    } catch (e) {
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

      {phase.kind === 'pick' && (
        <div className="stack">
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <button className="btn btn-primary btn-block" onClick={() => input.current?.click()}>📷 Fotografa lo scontrino</button>
          <button className="btn btn-block" onClick={manual}>Inserisci a mano</button>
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
