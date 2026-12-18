import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { getData } from '../../data'
import {
  extractPdfText, parseDigital, parseReceipt, readWithGemini, receiptKindOf, reviewFor, scanReceipt, type MatchHelpers, type ReviewState,
} from './engine'
import { getLearner } from './learning'
import { embedCache, loadEmbedder, semanticEnabled, setSemanticEnabled } from './semanticModel'
import { takeShared } from './shareTarget'
import { IosShortcutHelp } from './IosShortcutHelp'
import { ReviewScreen } from './ReviewScreen'
import { saveReview } from './save'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { getGeminiKey, setGeminiKey } from './geminiKey'
import { enqueuePhoto, enqueueReviewed, getQueued, isOfflineError, removeQueued } from './queue'
import './receipts.css'
import { Ink } from '../../ui/ink'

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
  const digital = useRef<HTMLInputElement>(null)
  const [pasting, setPasting] = useState<string | null>(null)
  const [semantic, setSemantic] = useState(semanticEnabled)
  // ogni nuova lettura riparte da una schermata di correzione pulita
  const [reviewKey, setReviewKey] = useState(0)
  const [params] = useSearchParams()
  const queueId = params.get('coda')
  const shared = params.get('condiviso')
  const sharedText = params.get('testo')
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

  // #/scontrini/nuovo?condiviso=1: file o testo arrivati dal menu Condividi (Android).
  // #/scontrini/nuovo?testo=...: testo mandato da Comandi Rapidi (iPhone).
  useEffect(() => {
    if (sharedText) {
      void fromText(sharedText)
      return
    }
    if (!shared) return
    void takeShared().then(({ files, text }) => {
      if (files[0]) void onDigital(files[0])
      else if (text) void fromText(text)
      else setError('Non è arrivato niente da importare: riprova a condividere lo scontrino.')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared, sharedText])

  /** Modello che impara (sempre) e modello per significato (se attivato). Se uno non va, si procede senza. */
  async function helpers(): Promise<MatchHelpers> {
    const ds = await getData()
    const learner = await getLearner(ds).catch(() => null)
    if (!semanticEnabled()) return { learner }
    setPhase({ kind: 'reading', progress: 0, what: 'Preparo l\'abbinamento per significato…' })
    const embedder = await loadEmbedder((p) => setPhase({ kind: 'reading', progress: p, what: 'Scarico il modello per significato (solo la prima volta)…' }))
      .catch(() => null)
    return { learner, embedder, embedCache }
  }

  /** Scontrino digitale: PDF (testo già dentro, niente OCR), screenshot (OCR, ma pulito) o testo. */
  async function onDigital(file: File | undefined) {
    if (!file) return
    const kind = receiptKindOf(file)
    if (kind === 'image') return onPhoto(file)
    setError(null)
    setPhase({ kind: 'reading', progress: 0.3, what: kind === 'pdf' ? 'Leggo il PDF…' : 'Leggo il testo…' })
    try {
      if (kind === 'pdf') {
        const lines = await extractPdfText(file)
        if (!lines.length) throw new Error('questo PDF contiene solo un\'immagine. Condividilo come immagine o fai uno screenshot.')
        await fromText(lines)
      } else if (kind === 'text') {
        await fromText(await file.text())
      } else {
        throw new Error('formato non riconosciuto. Vanno bene PDF, immagini e testo.')
      }
    } catch (e) {
      setError(`Importazione non riuscita: ${(e as Error).message}`)
      setPhase({ kind: 'pick' })
    }
  }

  async function fromText(input: string | string[]) {
    const receipt = parseDigital(input)
    if (!receipt.lines.length) {
      setError('Nel testo non trovo righe con un prezzo. È lo scontrino giusto?')
      setPhase({ kind: 'pick' })
      return
    }
    photo.current = null
    setHasPhoto(false)
    ocrText.current = typeof input === 'string' ? input : input.join('\n')
    const help = await helpers()
    setReviewKey((k) => k + 1)
    setPhase({ kind: 'review', state: await reviewFor(receipt, await getData(), help), lowQuality: false })
  }

  async function pasteText() {
    try {
      const t = await navigator.clipboard.readText()
      if (t.trim()) return void fromText(t)
    } catch {
      /* permesso negato: si incolla a mano */
    }
    setPasting('')
  }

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
      const help = await helpers()
      const ds = await getData()
      const r = await scanReceipt(file, ds, (p) => setPhase({ kind: 'reading', progress: p, what: 'Leggo lo scontrino…' }), help)
      ocrText.current = r.ocrText
      setReviewKey((k) => k + 1)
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
      setReviewKey((k) => k + 1)
      setPhase({ kind: 'review', state: await reviewFor(receipt, await getData(), await helpers()), lowQuality: false })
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
    setReviewKey((k) => k + 1)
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
        <div className="stack scan-options">
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <button className="btn btn-primary btn-block" onClick={() => input.current?.click()}><Ink name="camera" size={20} /> Fotografa lo scontrino</button>
          <input ref={later} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onLater(e.target.files?.[0])} />
          <button className="btn btn-block" onClick={() => later.current?.click()}>⏳ Scatta ora, leggi dopo</button>
          <input ref={digital} type="file" accept="application/pdf,.pdf,image/*,text/plain" hidden onChange={(e) => onDigital(e.target.files?.[0])} />
          <button className="btn btn-block" onClick={() => digital.current?.click()}><Ink name="file" size={20} /> Importa PDF o screenshot</button>
          <button className="btn btn-block" onClick={pasteText}><Ink name="clipboard" size={20} /> Incolla il testo dello scontrino</button>
          {pasting != null && (
            <div className="card stack">
              <label className="field">
                Testo dello scontrino
                <textarea rows={8} value={pasting} onChange={(e) => setPasting(e.target.value)} placeholder="Incolla qui il testo copiato dall'app" />
              </label>
              <button className="btn btn-primary" disabled={!pasting.trim()} onClick={() => { const t = pasting; setPasting(null); void fromText(t) }}>Leggi</button>
            </div>
          )}
          <button className="btn btn-block" onClick={manual}>Inserisci a mano</button>
          <Link className="btn btn-block" to="/scontrini/importa"><Ink name="folder" size={20} /> Importa da file (Trumf, Coop, Æ)</Link>
          <p className="muted small">
            La lettura avviene sul telefono: la foto non va a nessun servizio esterno. La prima volta scarica circa 10 MB di dati OCR.
            Consiglio: scontrino steso, tutta la larghezza nella foto, buona luce.
          </p>
          <details className="card">
            <summary>Scontrini digitali da Trumf, Coop e Rema</summary>
            <div className="stack small">
              <p>
                <strong>Android:</strong> con Dispensa installata sulla schermata Home, apri lo scontrino nell'app della catena (o il PDF arrivato
                per e-mail), tocca Condividi e scegli Dispensa. Va bene anche uno screenshot. Il PDF si legge senza OCR, quindi senza errori.
              </p>
              <IosShortcutHelp />
            </div>
          </details>
          <details className="card">
            <summary>Abbinamento per significato (facoltativo)</summary>
            <div className="stack small">
              <p className="muted">
                Dispensa impara già da ogni voce che confermi. Questo aiuto in più riconosce anche parole mai viste (es. «sjampinjong» → Funghi)
                con un piccolo modello che gira sul telefono. Si scarica una volta, circa 120 MB: meglio col Wi‑Fi.
              </p>
              <label className="row">
                <input type="checkbox" checked={semantic} onChange={(e) => { setSemantic(e.target.checked); setSemanticEnabled(e.target.checked) }} />
                <span>Usa l'abbinamento per significato</span>
              </label>
            </div>
          </details>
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
          key={reviewKey}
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
