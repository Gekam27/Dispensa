import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { getData, type Payment, type PaymentPatch, type SpendCategory } from '../../data'
import { formatNOK, formatSoldi } from '../../domain/money'
import { parseAmount } from '../../domain/money/amount'
import { categoryOf, visibleOf } from '../../domain/money/categories'
import { classifyPayment, ruleFromCorrection } from '../../domain/money/classify'
import { receiptCandidates } from '../../domain/money/match'
import { needsAttention } from '../../domain/money/totals'
import type { SoldiData } from './useSoldi'
import { Ink, CatIcon } from '../../ui/ink'

const when = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/**
 * Foglio di un pagamento: categoria in un tocco (con "anche le prossime volte?"), importo da sistemare,
 * doppione, scontrino abbinato, ignora / elimina.
 */
export function PaymentSheet({ payment: p, d, onClose, onSaved }: { payment: Payment; d: SoldiData; onClose: () => void; onSaved: () => void }) {
  const income = p.kind === 'income'
  const cls = income ? { category: p.category ?? 'entrate-altro', chainId: null, source: 'payment' as const } : classifyPayment(p, d.rules)
  const why = needsAttention(p, cls.category)
  const [remember, setRemember] = useState(true)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const first = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const linked = new Set(d.payments.flatMap((x) => (x.receipt_id ? [x.receipt_id] : [])))
  const receipt = p.receipt_id ? d.receipts.find((r) => r.id === p.receipt_id) : undefined
  const candidates = p.receipt_id ? [] : receiptCandidates(p, d.receipts, linked, d.rules)

  async function save(patch: PaymentPatch, rule?: { category: SpendCategory }) {
    setBusy(true)
    setErr(null)
    try {
      const ds = await getData()
      await ds.updatePayment(p.id, patch)
      if (rule && remember && !income) {
        const r = ruleFromCorrection(p.merchant, rule.category, p.chain_id)
        if (r) await ds.saveMerchantRule(r)
      }
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  async function remove() {
    setBusy(true)
    await (await getData()).deletePayment(p.id)
    onSaved()
  }

  const parsed = parseAmount(amount)
  const c = categoryOf(cls.category, d.categories)
  const choices = visibleOf(d.categories, income ? 'income' : 'expense')
  // La categoria attuale resta scegliibile anche se è nascosta.
  if (c && !choices.some((x) => x.id === c.id)) choices.push(c)
  // Portale nel body: la pagina (animata) crea un contesto di sovrapposizione che terrebbe il foglio sotto la tab bar.
  return createPortal(
    <div className="s-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="s-sheet" role="dialog" aria-modal="true" aria-labelledby="s-sheet-title">
        <span className="s-grip" aria-hidden="true" />
        <div className="s-sheet-head">
          <span className={`s-ico${c ? '' : ' q'}`} aria-hidden="true">{c ? <CatIcon icon={c.icon} label={c.label} /> : '?'}</span>
          <div className="grow">
            <h2 id="s-sheet-title">{p.merchant}</h2>
            <p className="muted small">
              {when.format(new Date(p.paid_at))}{p.card ? ` · ${p.card}` : ''} · {p.source === 'auto' ? 'arrivato da Apple Pay' : p.source === 'recurring' ? 'spesa fissa del mese' : 'aggiunto a mano'}
            </p>
          </div>
          <button className="d-link" onClick={onClose} ref={first}>Chiudi</button>
        </div>
        <div className={`s-sheet-amt ${p.amount_nok != null && (p.amount_nok < 0 || income) ? 'd-good' : ''}`}>
          {p.amount_nok == null ? <span className="muted">{p.amount_raw ?? '—'}</span> : income ? `+${formatSoldi(p.amount_nok)}` : p.amount_nok < 0 ? `Rimborso ${formatSoldi(-p.amount_nok)}` : formatSoldi(p.amount_nok)}
        </div>

        {why === 'amount' && (
          <div className="card stack">
            <p className="small">L'importo è arrivato come <b>«{p.amount_raw ?? 'vuoto'}»</b>{parseAmount(p.amount_raw).currency !== 'NOK' ? ' (non in corone)' : ''}: finché non scrivi quanto hai pagato in corone non conta nel budget.</p>
            <label className="field">Importo in corone
              <input inputMode="decimal" placeholder="es. 289,90" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <button className="btn btn-primary" disabled={busy || parsed.nok == null}
              onClick={() => save({ amount_nok: parsed.nok, status: p.status === 'review' ? 'new' : p.status, flag: null })}>
              Salva importo
            </button>
          </div>
        )}

        {why === 'duplicate' && (
          <div className="card stack">
            <p className="small">Un pagamento uguale da <b>{p.merchant}</b> è arrivato entro 2 minuti. A volte l'iPhone lo manda due volte.</p>
            <div className="s-actions">
              <button className="btn" disabled={busy} onClick={() => save({ status: 'ignored', flag: null })}>È un doppione: ignora</button>
              <button className="btn" disabled={busy} onClick={() => save({ status: 'ok', flag: null })}>Sono due spese vere</button>
            </div>
          </div>
        )}

        <h3>Categoria</h3>
        {!income && <label className="check small">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Anche le prossime volte per «{p.merchant}»</span>
        </label>}
        <div className="s-cats" role="group" aria-label="Categoria">
          {choices.map((x) => (
            <button key={x.id} className="s-cat" aria-pressed={cls.category === x.id} disabled={busy}
              onClick={() => save({ category: x.id, status: p.status === 'ignored' ? 'ok' : why === 'amount' || why === 'duplicate' ? p.status : 'ok' }, { category: x.id })}>
              <CatIcon icon={x.icon} label={x.label} size={20} /><span>{x.label}</span>
            </button>
          ))}
        </div>
        {cls.source === 'builtin' && !p.category && <p className="muted small">Indovinata dal nome del negozio. Tocca una categoria per confermarla o cambiarla.</p>}

        {!income && receipt && (
          <div className="card row">
            <span className="grow small">Scontrino abbinato: <Link to={`/scontrini/${receipt.id}`}>{d.chainName(receipt.chain_id)}, {formatNOK(receipt.total)}</Link>. Conta una volta sola.</span>
            <button className="d-link" disabled={busy} onClick={() => save({ receipt_id: null })}>Scollega</button>
          </div>
        )}
        {!income && candidates.length > 0 && (
          <div className="card stack">
            <p className="small"><b>È la stessa spesa di uno scontrino?</b> Abbinali e lo scontrino non si conta due volte.</p>
            {candidates.map((r) => (
              <button key={r.id} className="btn" disabled={busy} onClick={() => save({ receipt_id: r.id })}>
                <Ink name="receipt" size={18} /> {d.chainName(r.chain_id)} · {formatNOK(r.total)} · {when.format(new Date(r.purchased_at))}
              </button>
            ))}
          </div>
        )}

        <div className="s-actions">
          {p.status === 'ignored' ? (
            <button className="btn" disabled={busy} onClick={() => save({ status: 'ok' })}>Conta di nuovo</button>
          ) : (
            <button className="btn" disabled={busy} onClick={() => save({ status: 'ignored', flag: null })}>
              {p.source === 'recurring' ? 'Salta: questo mese no' : income ? 'Ignora: non conta' : 'Ignora: non è una spesa'}
            </button>
          )}
          {p.source !== 'auto' && !income && p.source === 'manual' && p.amount_nok != null && p.amount_nok > 0 && (
            <button className="btn" disabled={busy} onClick={() => save({ kind: 'income', category: 'entrate-altro', receipt_id: null })}>È un'entrata</button>
          )}
          {p.source === 'manual' && (confirmDelete
            ? <button className="btn btn-danger" disabled={busy} onClick={remove}>Sì, elimina</button>
            : <button className="btn" onClick={() => setConfirmDelete(true)}>Elimina</button>)}
        </div>
        {err && <p className="error" role="alert">{err}</p>}
      </div>
    </div>,
    document.body,
  )
}
