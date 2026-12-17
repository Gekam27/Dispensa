import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type PaymentKey } from '../../data'
import { MAX_KEYS } from '../../domain/money/ingest'
import { isDemo, supabaseConfig } from '../../lib/supabase'
import { useAsync } from '../../ui/hooks'
import './soldi.css'

const dateFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function CopyBox({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <div className="s-copy">
      <div className="row"><span className="grow">{label}</span>
        {typeof navigator !== 'undefined' && navigator.clipboard && (
          <button className="d-link" onClick={() => void navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 2000) })}>
            {done ? 'Copiato ✓' : 'Copia'}
          </button>
        )}
      </div>
      <div className={mono ? 's-key' : 'small'}>{value}</div>
    </div>
  )
}

/**
 * Altro › Pagamenti automatici: crea la chiave del telefono (mostrata una volta), spiega come costruire
 * il Comando Rapido che a ogni pagamento Apple Pay manda importo, negozio e carta a Dispensa.
 */
export function PaymentSetup() {
  const { data: keys, error, reload } = useAsync(async () => (await getData()).listPaymentKeys(), [])
  const [label, setLabel] = useState('iPhone')
  const [fresh, setFresh] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)

  const url = supabaseConfig.url || (isDemo ? 'https://il-tuo-progetto.supabase.co' : '')
  const publishable = supabaseConfig.key || (isDemo ? 'sb_publishable_… (in demo non c\'è)' : '')
  const endpoint = `${url}/rest/v1/rpc/ingest_payment`
  const appUrl = typeof location !== 'undefined' ? location.origin + location.pathname : ''
  const active = (keys ?? []).filter((k) => !k.revoked_at)

  async function create() {
    setBusy(true)
    setMsg(null)
    try {
      setFresh(await (await getData()).createPaymentKey(label))
      reload()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  async function test() {
    if (!fresh) return
    setBusy(true)
    try {
      await (await getData()).ingestPayment({ chiave: fresh, importo: '0,00 kr', esercente: 'Prova Dispensa', carta: 'Prova', quando: new Date().toISOString() })
      setMsg({ ok: true, text: 'Arrivata ✓ La trovi in Soldi come «Prova Dispensa» da 0 kr (puoi ignorarla).' })
      reload()
    } catch {
      setMsg({ ok: false, text: 'Non è arrivata. Controlla di aver eseguito 0009_soldi.sql su Supabase e riprova.' })
    } finally {
      setBusy(false)
    }
  }
  async function revoke(k: PaymentKey) {
    await (await getData()).revokePaymentKey(k.id)
    setRevoking(null)
    reload()
  }

  return (
    <section className="page stack">
      <div className="row"><Link className="btn" to="/impostazioni" aria-label="Indietro">‹</Link><h1>Pagamenti automatici</h1></div>
      <p className="small">Ogni volta che paghi con <b>Apple Pay</b>, l'iPhone manda a Dispensa importo, negozio e carta, in sottofondo e senza aprire l'app. Tu controlli solo la categoria, quando serve.</p>
      <p className="banner">Solo Apple Pay: i pagamenti con la carta fisica, online o in contanti non arrivano. Aggiungili a mano da Soldi.</p>

      <div className="card stack">
        <h2>1. Crea la chiave del telefono</h2>
        <p className="muted small">È una chiave che <b>può solo imbucare</b> spese: non legge niente dei tuoi dati. Dispensa ne tiene solo un'impronta, non la chiave stessa.</p>
        {fresh ? (
          <>
            <CopyBox label="La tua chiave (la vedi solo adesso)" value={fresh} />
            <p className="small"><b>Copiala adesso</b> nel Comando Rapido (passo 2). Quando lasci questa pagina non si può più vedere: se la perdi, creane una nuova.</p>
            <button className="btn" disabled={busy} onClick={test}>Manda una spesa di prova</button>
          </>
        ) : (
          <>
            <label className="field">Nome del dispositivo
              <input maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
            <button className="btn btn-primary" disabled={busy || active.length >= MAX_KEYS} onClick={create}>Crea la chiave</button>
            {active.length >= MAX_KEYS && <p className="muted small">Hai già {MAX_KEYS} chiavi attive: revocane una qui sotto per crearne un'altra.</p>}
          </>
        )}
        {msg && <p className={msg.ok ? 's-ok' : 'error'} role="status">{msg.text}</p>}
        <CopyBox label="Indirizzo di Dispensa (per «Ottieni contenuto di URL»)" value={endpoint} />
        <CopyBox label="Chiave pubblica dell'app (intestazione apikey)" value={publishable} />
      </div>

      <div className="card stack">
        <h2>2. Costruisci il Comando Rapido</h2>
        {/* Nomi dei campi = parametri di public.ingest_payment (0009_soldi.sql): chiave, importo, esercente, carta, quando. */}
        <p className="muted small">Una volta sola, sull'iPhone, nell'app <b>Comandi</b>. Circa 5 minuti.</p>
        <ol className="s-steps">
          <li>Apri <em>Comandi</em>, scheda <em>Automazione</em> in basso, tocca <em>+</em> (o <em>Nuova automazione</em>).</li>
          <li>Scorri fino a <em>Transazione</em> (sezione Wallet) e toccala.</li>
          <li>In <em>Carte</em> scegli le carte con cui paghi; lascia tutte le categorie. Sotto scegli <em>Esegui immediatamente</em> e <b>spegni</b> <em>Notifica quando viene eseguita</em>. Tocca <em>Avanti</em>, poi <em>Nuovo comando rapido vuoto</em>.</li>
          <li>Aggiungi l'azione <em>Testo</em> e incolla dentro la chiave del passo 1.</li>
          <li>Aggiungi l'azione <em>Dizionario</em>. Con <em>Aggiungi nuovo elemento › Testo</em> crea 5 righe; a sinistra il nome esatto, a destra il valore (tocca il campo e scegli la variabile):
            <ul>
              <li><code>chiave</code> → variabile <em>Testo</em> (quella del passo 4)</li>
              <li><code>importo</code> → <em>Input comando rapido</em>, poi tocca la variabile e scegli <em>Importo</em></li>
              <li><code>esercente</code> → <em>Input comando rapido</em> › <em>Esercente</em></li>
              <li><code>carta</code> → <em>Input comando rapido</em> › <em>Carta o pass</em></li>
              <li><code>quando</code> → <em>Data attuale</em>, poi tocca la variabile: formato data <em>ISO 8601</em>, con l'ora</li>
            </ul>
          </li>
          <li>Aggiungi <em>Ottieni contenuto di URL</em>:
            <ul>
              <li>URL: l'indirizzo di Dispensa qui sopra</li>
              <li>tocca <em>›</em> per aprire le opzioni: <em>Metodo</em> <code>POST</code></li>
              <li><em>Intestazioni</em>: <code>apikey</code> = la chiave pubblica dell'app qui sopra; <code>Content-Type</code> = <code>application/json</code></li>
              <li><em>Corpo della richiesta</em>: <em>File</em>, e come file la variabile <em>Dizionario</em>. (Se preferisci, scegli <em>JSON</em> e aggiungi lì le stesse 5 righe al posto del Dizionario.)</li>
            </ul>
          </li>
          <li>Aggiungi <em>Se</em>: <em>Contenuto di URL</em> <em>contiene</em> <code>message</code> (vuol dire che Dispensa non l'ha accettato). Dentro il Se metti <em>Mostra notifica</em> con il testo <code>Non arrivato a Dispensa</code>, senza importo né negozio.
            <ul>
              <li>Facoltativo, sempre dentro il Se: <em>Apri URL</em> con <code>{appUrl}#/soldi/nuovo?a=IMPORTO&amp;m=ESERCENTE</code>, mettendo al posto di IMPORTO ed ESERCENTE le variabili <em>Importo</em> ed <em>Esercente</em>: si apre Dispensa con la spesa già scritta.</li>
            </ul>
          </li>
          <li>Tocca <em>Fine</em>. Prova: paga qualcosa con Apple Pay e guarda qui sotto <em>Ultimo pagamento ricevuto</em>.</li>
        </ol>
        <p className="muted small">Senza rete il Comando si ferma con un errore di Comandi e la spesa non arriva: aggiungila a mano da Soldi.</p>
      </div>

      <div className="card stack">
        <h2>Cosa riceve Dispensa</h2>
        <ul className="s-yesno">
          <li>l'importo (es. 312,50 kr)</li>
          <li>il nome del negozio, come lo scrive Wallet</li>
          <li>il nome della carta (es. «Visa»): se c'è un numero lungo, Dispensa lo cancella</li>
          <li>data e ora del pagamento</li>
        </ul>
        <ul className="s-yesno no">
          <li>il numero della carta (l'iPhone non lo dà)</li>
          <li>dove ti trovi, il saldo, altre app</li>
        </ul>
        <p className="muted small">Non condividere mai il Comando Rapido: contiene la chiave. Se succede, o se perdi il telefono, revoca la chiave qui sotto e creane una nuova.</p>
      </div>

      <div className="card stack">
        <h2>Le tue chiavi</h2>
        {error && <p className="error">Non riesco a leggere le chiavi: {error.message}. Hai eseguito 0009_soldi.sql?</p>}
        {keys && keys.length === 0 && <p className="muted small">Nessuna chiave per ora.</p>}
        <div>
          {(keys ?? []).map((k) => (
            <div key={k.id} className={`s-keyrow${k.revoked_at ? ' off' : ''}`}>
              <span className="grow small">
                <b>{k.label}</b>
                <span className="muted nav-sub">
                  creata il {dateFmt.format(new Date(k.created_at))} · {k.revoked_at ? `revocata il ${dateFmt.format(new Date(k.revoked_at))}`
                    : k.last_used_at ? `ultimo pagamento ricevuto ${dateTimeFmt.format(new Date(k.last_used_at))}` : 'nessun pagamento ricevuto'}
                </span>
              </span>
              {!k.revoked_at && (revoking === k.id
                ? <button className="d-link d-danger" onClick={() => revoke(k)}>Sì, revoca</button>
                : <button className="d-link" onClick={() => setRevoking(k.id)}>Revoca</button>)}
            </div>
          ))}
        </div>
        <p className="muted small">Revocare una chiave ferma subito quel Comando Rapido. Per cambiarla: revoca e creane una nuova, poi incollala nell'azione Testo.</p>
      </div>
    </section>
  )
}
