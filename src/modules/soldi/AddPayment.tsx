import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { getData, type MoneyKind, type SpendCategory } from '../../data'
import { simbolo, valutaDi } from '../../domain/currency'
import { formatSoldi } from '../../domain/money'
import { parseAmount } from '../../domain/money/amount'
import { visibleOf } from '../../domain/money/categories'
import { classifyMerchant } from '../../domain/money/classify'
import { useAsync } from '../../ui/hooks'
import { SearchPicker } from '../../ui/SearchPicker'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { loadBudgetSetup } from './useSoldi'
import './soldi.css'
import { CatIcon } from '../../ui/ink'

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
  const [kind, setKind] = useState<MoneyKind>(() => (params.get('tipo') === 'entrata' ? 'income' : 'expense'))
  const [picked, setPicked] = useState<SpendCategory | null>(null)
  const [chain, setChain] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [chains, rules, settings] = await Promise.all([ds.listChains(), ds.listMerchantRules().catch(() => []), ds.getSettings()])
    return { chains, rules, ...(await loadBudgetSetup(ds, settings)) }
  }, [])

  const read = parseAmount(amount)
  // Senza simbolo vale la valuta scelta per Soldi; un simbolo diverso da quella non si accetta.
  const valuta = valutaDi('soldi')
  const parsed = { currency: read.currency, nok: read.currency === 'NOK' || read.currency === valuta ? read.amount : null }
  const guess = useMemo(() => classifyMerchant(merchant, data?.rules ?? []), [merchant, data])
  const choices = data ? visibleOf(data.categories, kind) : []
  const category = picked ?? (kind === 'expense' ? guess.category : null)
  const income = kind === 'income'
  const chainId = chain || guess.chainId || ''

  async function save() {
    if (parsed.nok == null) { setErr(`Scrivi l'importo in ${simbolo('soldi')}, es. 312,50.`); return }
    if (!merchant.trim()) { setErr(income ? 'Scrivi da chi arriva, es. Stipendio.' : 'Scrivi dove hai pagato.'); return }
    if (income && parsed.nok <= 0) { setErr("Un'entrata è un importo positivo."); return }
    if (income && data?.needsBudgetMigration) { setErr('Per le entrate esegui prima 0010_budget.sql nel SQL Editor di Supabase.'); return }
    setBusy(true)
    try {
      await (await getData()).addPayment({
        amount_nok: parsed.nok, amount_raw: amount.trim(), merchant: merchant.trim().slice(0, 80), paid_at: new Date(when).toISOString(),
        category: category ?? (income ? 'entrate-altro' : 'altro'), chain_id: !income && category === 'spesa' && chainId ? chainId : null,
        note: note.trim() || null, status: 'ok', ...(income ? { kind: 'income' as const } : {}),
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
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1>{income ? 'Nuova entrata' : 'Nuova spesa'}</h1></div>
      <div className="d-seg" role="group" aria-label="Tipo">
        <button aria-pressed={!income} onClick={() => { setKind('expense'); setPicked(null) }}>Spesa</button>
        <button aria-pressed={income} onClick={() => { setKind('income'); setPicked(null) }}>Entrata</button>
      </div>
      {params.get('a') && <p className="banner">Non era arrivata da sola: controlla e salva.</p>}
      <div className="card stack">
        <label className="field">Importo ({simbolo('soldi')})
          <input inputMode="decimal" autoComplete="off" placeholder="es. 312,50" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        {amount && parsed.nok == null && <p className="small error">{read.amount != null ? `Scrivi l'importo in ${simbolo('soldi')}.` : 'Non riesco a leggere l\'importo.'}</p>}
        {!income && parsed.nok != null && parsed.nok < 0 && <p className="small muted">Importo negativo: è un rimborso di {formatSoldi(-parsed.nok)}.</p>}
        <label className="field">{income ? 'Da chi / cosa' : 'Dove'}
          <input autoComplete="off" placeholder={income ? 'es. Stipendio, Mamma, Vipps da Ola' : 'es. REMA 1000, AtB, Espresso House'} maxLength={80} value={merchant} onChange={(e) => setMerchant(e.target.value)} />
        </label>
        <label className="field">Quando
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
      </div>
      <div className="card stack">
        <h2>Categoria</h2>
        <div className="s-cats" role="group" aria-label="Categoria">
          {choices.map((x) => (
            <button key={x.id} type="button" className="s-cat" aria-pressed={category === x.id} onClick={() => setPicked(x.id)}>
              <CatIcon icon={x.icon} label={x.label} size={20} /><span>{x.label}</span>
            </button>
          ))}
        </div>
        {!income && !picked && guess.category && <p className="muted small">Indovinata da «{merchant}».</p>}
        {!income && category === 'spesa' && data && (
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
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>{income ? "Salva l'entrata" : 'Salva la spesa'}</button>
    </section>
  )
}
