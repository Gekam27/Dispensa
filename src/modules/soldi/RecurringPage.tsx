import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { getData, type MoneyKind, type RecurringPayment } from '../../data'
import { simbolo, valutaDi } from '../../domain/currency'
import { formatSoldi } from '../../domain/money'
import { parseAmount } from '../../domain/money/amount'
import { categoryOf, visibleOf, type MoneyCategory } from '../../domain/money/categories'
import { monthlyFixed, monthStartYmd } from '../../domain/money/recurring'
import { useAsync } from '../../ui/hooks'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { MigrationNote } from './SoldiPage'
import { loadBudgetSetup, syncRecurring } from './useSoldi'
import './soldi.css'
import { Ink, CatIcon } from '../../ui/ink'

/** Soldi › Spese fisse: affitto, telefono, abbonamenti, stipendio. Ogni mese, il giorno giusto, diventano un movimento. */
export function RecurringPage() {
  const { data, reload, error } = useAsync(async () => {
    const ds = await getData()
    return loadBudgetSetup(ds, await ds.getSettings())
  }, [])
  const [editing, setEditing] = useState<RecurringPayment | 'new-expense' | 'new-income' | null>(null)
  const done = () => { setEditing(null); invalidateDashboard(); reload() }

  return (
    <section className="page stack">
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1>Spese fisse</h1></div>
      {error && <p className="error" role="alert">{error.message}</p>}
      {data && (
        <>
          <MigrationNote show={data.needsBudgetMigration} />
          <p className="muted small">Quello che paghi (o ricevi) ogni mese. Il giorno giusto compare da solo tra i movimenti e conta nel budget: non devi segnarlo tu. Se un mese non c'è, aprilo e tocca «Salta».</p>
          <Summary list={data.recurring} />
          {(['expense', 'income'] as MoneyKind[]).map((kind) => {
            const list = data.recurring.filter((r) => r.kind === kind)
            return (
              <section className="card stack" key={kind} aria-labelledby={`rec-${kind}`}>
                <h2 id={`rec-${kind}`}>{kind === 'expense' ? 'Spese fisse' : 'Entrate fisse'}</h2>
                {list.length ? (
                  <ul className="s-list s-upcoming">
                    {list.map((r) => {
                      const c = categoryOf(r.category, data.categories)
                      return (
                        <li key={r.id} className={r.active ? '' : 'off'}>
                          <button className="s-recrow" onClick={() => setEditing(r)}>
                            <span className="s-ico" aria-hidden="true">{c ? <CatIcon icon={c.icon} label={c.label} /> : <Ink name="repeat" />}</span>
                            <span className="s-what">
                              <span className="s-name">{r.label}</span>
                              <span className="s-meta">{dayLabel(r.day_of_month)} · {c?.label ?? 'Altro'}{r.active ? '' : ' · in pausa'}</span>
                            </span>
                            <span className={`s-amt ${kind === 'income' ? 'refund' : ''}`}>{kind === 'income' ? '+' : ''}{formatSoldi(r.amount_nok)}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : <p className="muted small">{kind === 'expense' ? 'Nessuna: aggiungi affitto, telefono, internet, abbonamenti…' : 'Nessuna: aggiungi stipendio, borsa di studio, soldi da casa…'}</p>}
                <button className="btn" disabled={data.needsBudgetMigration} onClick={() => setEditing(kind === 'expense' ? 'new-expense' : 'new-income')}>
                  + {kind === 'expense' ? 'Spesa fissa' : 'Entrata fissa'}
                </button>
              </section>
            )
          })}
          {editing && (
            <RecurringForm
              key={typeof editing === 'string' ? editing : editing.id}
              initial={typeof editing === 'string' ? null : editing}
              kind={typeof editing === 'string' ? (editing === 'new-income' ? 'income' : 'expense') : editing.kind}
              cats={data.categories} onClose={() => setEditing(null)} onSaved={done}
            />
          )}
        </>
      )}
    </section>
  )
}

const dayLabel = (d: number) => (d >= 31 ? 'ultimo giorno del mese' : `il ${d} di ogni mese`)

function Summary({ list }: { list: RecurringPayment[] }) {
  const f = monthlyFixed(list)
  if (!f.expense && !f.income) return null
  return (
    <div className="card s-budget-sum">
      <div><small>Spese fisse</small><b>{formatSoldi(f.expense)}</b></div>
      <div><small>Entrate fisse</small><b>+{formatSoldi(f.income)}</b></div>
      <div><small>Al mese</small><b>{f.income - f.expense >= 0 ? '+' : '−'}{formatSoldi(Math.abs(f.income - f.expense))}</b></div>
    </div>
  )
}

function RecurringForm({ initial, kind, cats, onClose, onSaved }: {
  initial: RecurringPayment | null; kind: MoneyKind; cats: MoneyCategory[]; onClose: () => void; onSaved: () => void
}) {
  const [now] = useState(() => new Date())
  const choices = visibleOf(cats, kind)
  const [label, setLabel] = useState(initial?.label ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.amount_nok).replace('.', ',') : '')
  const [category, setCategory] = useState(initial?.category ?? (kind === 'income' ? 'lavoro' : 'casa'))
  const [day, setDay] = useState(String(initial?.day_of_month ?? Math.min(now.getDate(), 28)))
  const [fromNext, setFromNext] = useState(false)
  const [active, setActive] = useState(initial?.active ?? true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const read = parseAmount(amount)
  const parsed = { nok: read.currency === 'NOK' || read.currency === valutaDi('soldi') ? read.amount : null }
  const dayN = Number(day)

  async function save() {
    if (!label.trim()) return setErr('Scrivi un nome, es. Affitto.')
    if (parsed.nok == null || parsed.nok <= 0) return setErr(`Scrivi l'importo in ${simbolo('soldi')}, es. 4950.`)
    if (!(dayN >= 1 && dayN <= 31)) return setErr('Il giorno va da 1 a 31.')
    setBusy(true)
    try {
      const ds = await getData()
      const saved = await ds.saveRecurring({
        ...(initial ? { id: initial.id } : { starts_on: monthStartYmd(now, fromNext ? 1 : 0) }),
        label: label.trim().slice(0, 80), amount_nok: parsed.nok, kind, category, day_of_month: dayN, active,
      })
      await syncRecurring(ds, [saved])
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  async function remove() {
    if (!initial) return
    setBusy(true)
    await (await getData()).deleteRecurring(initial.id)
    onSaved()
  }

  const passed = !initial && dayN >= 1 && dayN <= now.getDate()
  // Foglio dal basso, come quello dei pagamenti (portale: sopra la tab bar).
  return createPortal(
    <div className="s-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section className="s-sheet" role="dialog" aria-modal="true" aria-labelledby="rec-form">
      <span className="s-grip" aria-hidden="true" />
      <div className="d-row"><h2 id="rec-form">{initial ? 'Modifica' : kind === 'expense' ? 'Nuova spesa fissa' : 'Nuova entrata fissa'}</h2><button className="d-link" onClick={onClose}>Chiudi</button></div>
      <label className="field">Nome
        <input value={label} maxLength={80} placeholder={kind === 'expense' ? 'es. Affitto SiT, Telia, Spotify' : 'es. Stipendio, Borsa di studio'} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="field">Importo al mese ({simbolo('soldi')})
        <input inputMode="decimal" value={amount} placeholder="es. 4950" onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="field">Giorno del mese
        <input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      </label>
      {dayN === 31 && <p className="muted small">Nei mesi più corti conta l'ultimo giorno.</p>}
      <div className="s-cats" role="group" aria-label="Categoria">
        {choices.map((c) => (
          <button key={c.id} type="button" className="s-cat" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
            <CatIcon icon={c.icon} label={c.label} size={20} /><span>{c.label}</span>
          </button>
        ))}
      </div>
      {passed && (
        <label className="check small">
          <input type="checkbox" checked={!fromNext} onChange={(e) => setFromNext(!e.target.checked)} />
          <span>Il {dayN} è già passato: {kind === 'expense' ? "l'ho già pagata" : "l'ho già ricevuta"} anche questo mese</span>
        </label>
      )}
      {initial && (
        <label className="check small">
          <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
          <span>In pausa (non segnarla più finché non la riattivo)</span>
        </label>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="s-actions">
        <button className="btn btn-primary" disabled={busy} onClick={save}>Salva</button>
        {initial && (confirm
          ? <button className="btn btn-danger" disabled={busy} onClick={remove}>Sì, elimina</button>
          : <button className="btn" onClick={() => setConfirm(true)}>Elimina</button>)}
      </div>
      {initial && <p className="muted small">Eliminandola, i movimenti dei mesi passati restano.</p>}
    </section>
    </div>,
    document.body,
  )
}
