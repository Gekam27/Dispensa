import { Ink } from '../../ui/ink'
import { useMemo, useState } from 'react'
import { getData, type Chain, type Item } from '../../data'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'
import { SearchPicker } from '../../ui/SearchPicker'
import {
  acceptMismatch, addLine, confirmSuggestions, deleteLine, editLine, setChain, setDate, setItem, setPrintedTotal,
  UNKNOWN_CHAIN, type LineKind, type ParsedLine, type ReviewState, type Suggestion,
} from './engine'

const KIND_LABEL: Record<LineKind, string> = { item: 'Articolo', discount: 'Sconto', pant: 'Pant (deposito)', pant_return: 'Buono vuoti' }
const num = (v: string) => Number(v.replace(',', '.').replace(/\s/g, ''))

interface Props {
  initial: ReviewState
  lowQuality: boolean
  canUseGemini: boolean
  onRetryGemini: () => void
  onSave: (s: ReviewState) => void
  onCancel: () => void
}

/** Schermata di correzione: righe dubbie evidenziate, voce proposta per ogni articolo, totali che si ricalcolano. */
export function ReviewScreen({ initial, lowQuality, canUseGemini, onRetryGemini, onSave, onCancel }: Props) {
  const [st, setSt] = useState(initial)
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [chains, items] = await Promise.all([ds.listChains(), ds.listItems()])
    return { chains, items: items.filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name, 'it')) }
  }, [])
  const r = st.receipt
  const doubtful = useMemo(() => new Set(st.toCheck), [st.toCheck])
  const pending = Object.values(st.items).filter((s) => s.needsConfirmation && (s.itemId || s.newItem)).length

  return (
    <div className="stack receipt-review">
      {lowQuality && (
        <div className="banner warn-banner">
          Lettura incerta: controlla le righe evidenziate.
          {canUseGemini && <button className="btn" onClick={onRetryGemini}>Riprova con Gemini</button>}
        </div>
      )}

      <div className="card stack">
        <label className="field">
          Catena
          <select value={r.chainId} onChange={(e) => setSt(setChain(st, e.target.value))}>
            {r.chainId === UNKNOWN_CHAIN && <option value={UNKNOWN_CHAIN}>Scegli…</option>}
            {data?.chains.map((c: Chain) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="field grow">
            Data
            <input type="date" value={r.date ?? ''} onChange={(e) => setSt(setDate(st, e.target.value || null))} />
          </label>
          <label className="field grow">
            Totale pagato
            <input inputMode="decimal" defaultValue={r.printedTotal?.toFixed(2).replace('.', ',') ?? ''}
              onBlur={(e) => setSt(setPrintedTotal(st, e.target.value.trim() ? num(e.target.value) : null))} />
          </label>
        </div>
      </div>

      {pending > 0 && (
        <button className="btn" onClick={() => setSt(confirmSuggestions(st))}>Conferma le {pending} voci proposte</button>
      )}

      <ul className="list">
        {r.lines.map((l) => (
          <LineRow key={l.id} line={l} doubtful={doubtful.has(l.id)} suggestion={st.items[l.id]} items={data?.items ?? []}
            onEdit={(c) => setSt(editLine(st, l.id, c))}
            onDelete={() => setSt(deleteLine(st, l.id))}
            onItem={(choice) => setSt(setItem(st, l.id, choice))} />
        ))}
      </ul>
      <button className="btn" onClick={() => setSt(addLine(st, { name: '', amount: 0 }))}>+ Aggiungi riga</button>

      <div className="card stack totals">
        <div className="row"><span className="grow">Somma righe</span><strong>{formatNOK(r.computedTotal)}</strong></div>
        {r.printedTotal != null && (
          <div className={`row ${r.totalMatches ? '' : 'error'}`}><span className="grow">Totale scontrino</span><strong>{formatNOK(r.printedTotal)}</strong></div>
        )}
        <div className="row"><span className="grow">Spesa vera (senza pant)</span><strong>{formatNOK(r.spend)}</strong></div>
        {(r.pantPaid !== 0 || r.pantReturned !== 0) && (
          <div className="row muted small"><span className="grow">Pant pagato / buono vuoti</span><span>{formatNOK(r.pantPaid)} / {formatNOK(r.pantReturned)}</span></div>
        )}
      </div>

      {st.blockers.length > 0 && (
        <div className="small muted" aria-live="polite">
          Per salvare manca:
          <ul className="blockers">{st.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {!r.totalMatches && r.printedTotal != null && !r.mismatchAccepted && (
        <button className="btn" onClick={() => setSt(acceptMismatch(st))}>Salva lo stesso con la differenza</button>
      )}
      <button className="btn btn-primary btn-block" disabled={!st.canSave} onClick={() => onSave(confirmSuggestions(st, 0))}>Salva scontrino</button>
      <button className="btn btn-block" onClick={onCancel}>Annulla</button>
    </div>
  )
}

function LineRow({ line: l, doubtful, suggestion, items, onEdit, onDelete, onItem }: {
  line: ParsedLine
  doubtful: boolean
  suggestion: Suggestion | undefined
  items: Item[]
  onEdit: (c: Partial<ParsedLine>) => void
  onDelete: () => void
  onItem: (c: Pick<Suggestion, 'itemId' | 'newItem'>) => void
}) {
  const value = suggestion?.itemId ?? (suggestion?.newItem ? `new:${suggestion.newItem.name}` : '')
  return (
    <li className={`card stack line ${doubtful ? 'doubtful' : ''} kind-${l.kind}`}>
      <div className="row">
        <input className="grow name" aria-label="Nome" defaultValue={l.name} onBlur={(e) => e.target.value !== l.name && onEdit({ name: e.target.value })} />
        <input className="amount" aria-label="Importo" inputMode="decimal" defaultValue={l.amount.toFixed(2).replace('.', ',')}
          key={l.amount} onBlur={(e) => num(e.target.value) !== l.amount && onEdit({ amount: num(e.target.value) })} />
        <button className="btn icon" aria-label="Togli riga" onClick={onDelete}><Ink name="close" size={18} /></button>
      </div>
      <div className="row small">
        <select aria-label="Tipo" value={l.kind} onChange={(e) => onEdit({ kind: e.target.value as LineKind })}>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {l.qty != null && <span className="muted">{l.unit === 'kg' ? `${l.qty} kg` : `${l.qty} pz`} × {l.unitPrice?.toFixed(2)}</span>}
        {l.discount < 0 && <span className="muted">sconto {l.discount.toFixed(2)}</span>}
      </div>
      {l.kind === 'item' && (
        <div className="field">
          Voce {suggestion?.needsConfirmation && (suggestion.itemId || suggestion.newItem) ? <em>({proposalText(suggestion)})</em> : null}
          <SearchPicker
            label="Voce"
            placeholder="Cerca una voce…"
            options={[
              ...(suggestion?.newItem && !suggestion.itemId ? [{ id: `new:${suggestion.newItem.name}`, label: `Nuova: ${suggestion.newItem.name}` }] : []),
              ...items.map((i) => ({ id: i.id, label: i.name, keywords: i.search_terms })),
            ]}
            value={value}
            onChange={(v) => {
              if (v.startsWith('new:')) onItem({ itemId: null, newItem: suggestion?.newItem ?? { name: v.slice(4), category_id: 'altro', unit: 'pz' } })
              else onItem({ itemId: v || null })
            }}
            footer={(query, close) => (
              <li>
                <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => {
                  const name = (query.trim() || prompt('Nome della nuova voce (es. macinato, riso)')?.trim()) ?? ''
                  close()
                  if (name) onItem({ itemId: null, newItem: { name: name[0].toUpperCase() + name.slice(1), category_id: 'altro', unit: 'pz' } })
                }}>
                  + Nuova voce{query.trim() ? ` «${query.trim()}»` : '…'}
                </button>
              </li>
            )}
          />
        </div>
      )}
      {l.flags.length > 0 && <p className="muted small">{l.flags.map(flagText).join(' · ')}</p>}
    </li>
  )
}

function proposalText(s: Suggestion): string {
  if (s.source === 'model') return s.like ? `come «${s.like}»` : 'imparata dalle tue scelte'
  if (s.source === 'semantic') return 'proposta per significato'
  return 'proposta'
}

function flagText(f: string): string {
  return ({
    low_ocr_confidence: 'letto male', odd_characters: 'caratteri strani', short_name: 'nome troppo corto', unusually_high: 'importo alto',
    qty_price_mismatch: 'quantità × prezzo non torna', amount_computed: 'importo calcolato', discount_without_item: 'sconto senza articolo',
    ai_read: 'letto da Gemini',
  } as Record<string, string>)[f] ?? f
}
