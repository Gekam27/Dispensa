import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { getData, type SpendCategory } from '../../data'
import { simbolo, valutaDi } from '../../domain/currency'
import { formatSoldi } from '../../domain/money'
import { parseAmount } from '../../domain/money/amount'
import { SPEND_CATEGORIES } from '../../domain/money/categories'
import { classifyMerchant } from '../../domain/money/classify'
import { useAsync } from '../../ui/hooks'
import { SearchPicker } from '../../ui/SearchPicker'
import { invalidateDashboard } from '../dashboard/useDashboard'
import './soldi.css'

/** "YYYY-MM-DDTHH:MM" in ora locale, per <input type="datetime-local">. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

/**
 * Spesa aggiunta a mano (carta fisica, online, contanti) o arrivata dal link "Non arrivato a Dispensa"
 * del Comando Rapido: #/soldi/nuovo?a=312,50 kr&m=REMA 1000 precompila importo ed esercente.
 */
export function AddPayment() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [amount, setAmount] = useState(() => (params.get('a') ?? '').slice(0, 40))
  const [merchant, setMerchant] = useState(() => (params.get('m') ?? '').slice(0, 80))
  const [when, setWhen] = useState(() => localInput(new Date()))
  const [picked, setPicked] = useState<SpendCategory | null>(null)
  const [chain, setChain] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [chains, rules] = await Promise.all([ds.listChains(), ds.listMerchantRules().catch(() => [])])
    return { chains, rules }
  }, [])

  const read = parseAmount(amount)
  // Senza simbolo vale la valuta scelta per Soldi; un simbolo diverso da quella non si accetta.
  const valuta = valutaDi('soldi')
  const value = read.currency === 'NOK' || read.currency === valuta ? read.amount : null
  const parsed = { currency: read.currency, nok: value }
  const guess = useMemo(() => classifyMerchant(merchant, data?.rules ?? []), [merchant, data])
  const category = picked ?? guess.category
  const chainId = chain || guess.chainId || ''

  async function save() {
    if (parsed.nok == null) { setErr(`Scrivi l'importo in ${simbolo('soldi')}, es. 312,50.`); return }
    if (!merchant.trim()) { setErr('Scrivi dove hai pagato.'); return }
    setBusy(true)
    try {
      await (await getData()).addPayment({
        amount_nok: parsed.nok, amount_raw: amount.trim(), merchant: merchant.trim().slice(0, 80), paid_at: new Date(when).toISOString(),
        category: category ?? 'altro', chain_id: category === 'spesa' && chainId ? chainId : null, note: note.trim() || null, status: 'ok',
      })
      invalidateDashboard()
      navigate('/soldi', { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="page stack">
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1>Nuova spesa</h1></div>
      {params.get('a') && <p className="banner">Non era arrivata da sola: controlla e salva.</p>}
      <div className="card stack">
        <label className="field">Importo ({simbolo('soldi')})
          <input inputMode="decimal" autoComplete="off" placeholder="es. 312,50" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        {amount && parsed.nok == null && <p className="small error">{read.amount != null ? `Scrivi l'importo in ${simbolo('soldi')}.` : 'Non riesco a leggere l\'importo.'}</p>}
        {parsed.nok != null && parsed.nok < 0 && <p className="small muted">Importo negativo: è un rimborso di {formatSoldi(-parsed.nok)}.</p>}
        <label className="field">Dove
          <input autoComplete="off" placeholder="es. REMA 1000, AtB, Espresso House" maxLength={80} value={merchant} onChange={(e) => setMerchant(e.target.value)} />
        </label>
        <label className="field">Quando
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
      </div>
      <div className="card stack">
        <h2>Categoria</h2>
        <div className="s-cats" role="group" aria-label="Categoria">
          {SPEND_CATEGORIES.map((x) => (
            <button key={x.id} type="button" className="s-cat" aria-pressed={category === x.id} onClick={() => setPicked(x.id)}>
              <span aria-hidden="true">{x.icon}</span><span>{x.label}</span>
            </button>
          ))}
        </div>
        {!picked && guess.category && <p className="muted small">Indovinata da «{merchant}».</p>}
        {category === 'spesa' && data && (
          <div className="field">Supermercato <span className="muted">(per abbinare lo scontrino)</span>
            <SearchPicker label="Supermercato" placeholder="Cerca la catena" value={chainId}
              options={data.chains.map((c) => ({ id: c.id, label: c.name }))} onChange={setChain} />
          </div>
        )}
        <label className="field">Nota <span className="muted">(facoltativa)</span>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>Salva la spesa</button>
    </section>
  )
}
