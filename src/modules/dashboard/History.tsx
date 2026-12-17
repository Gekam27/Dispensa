import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { pricePerUnit } from '../../domain/units'
import { useAsync } from '../../ui/hooks'
import { dateTime, kr, kr2, monthLong, perUnit } from './format'
import { invalidateDashboard, type DashData } from './useDashboard'

export function History({ d, reload }: { d: DashData; reload: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const needle = q.trim().toLowerCase()

  const byReceipt = useMemo(() => {
    const m = new Map<string, { spend: number; count: number; text: string }>()
    for (const l of d.lines) {
      const cur = m.get(l.receipt_id) ?? { spend: 0, count: 0, text: '' }
      cur.spend += l.real_total
      cur.count += 1
      cur.text += ` ${l.raw_name} ${d.item(l.item_id)?.name ?? ''}`.toLowerCase()
      m.set(l.receipt_id, cur)
    }
    return m
  }, [d])

  const groups = useMemo(() => {
    const out: { month: string; ids: string[]; total: number }[] = []
    for (const r of d.receipts) {
      if (r.status !== 'confirmed') continue
      const info = byReceipt.get(r.id)
      if (needle && !info?.text.includes(needle) && !d.chainName(r.chain_id).toLowerCase().includes(needle)) continue
      const m = monthLong(new Date(r.purchased_at))
      let g = out[out.length - 1]
      if (!g || g.month !== m) out.push((g = { month: m, ids: [], total: 0 }))
      g.ids.push(r.id)
      g.total += info?.spend ?? 0
    }
    return out
  }, [d, byReceipt, needle])
  const receipt = (id: string) => d.receipts.find((r) => r.id === id)!

  return (
    <>
      <input className="d-search" type="search" aria-label="Cerca negli scontrini" placeholder="Cerca prodotto o negozio…" value={q} onChange={(e) => setQ(e.target.value)} />
      {groups.length === 0 && <p className="muted">{needle ? 'Nessuno scontrino trovato.' : 'Ancora nessuno scontrino: scansionane uno.'}</p>}
      {groups.map((g) => (
        <section key={g.month} className="d-group">
          <div className="d-row d-group-head"><h2 className="d-month">{g.month}</h2><span className="muted">{kr(g.total)}</span></div>
          <ul className="card d-list d-receipts">
            {g.ids.map((id) => {
              const r = receipt(id)
              const info = byReceipt.get(id)
              const isOpen = open === id
              return (
                <li key={id}>
                  <button className="d-receipt-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
                    <span className="d-receipt-who"><i className="d-dot" style={{ background: d.chainColor(r.chain_id) }} />
                      <span><b>{d.chainName(r.chain_id)}</b>
                        <span className="muted small d-receipt-meta">{dateTime(new Date(r.purchased_at))} · {info?.count ?? 0} {info?.count === 1 ? 'articolo' : 'articoli'}</span></span></span>
                    <span className="num">{kr2(info?.spend ?? 0)}</span>
                  </button>
                  {isOpen && <ReceiptLines id={id} d={d} onDeleted={() => { setOpen(null); invalidateDashboard(); reload() }} />}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}

function ReceiptLines({ id, d, onDeleted }: { id: string; d: DashData; onDeleted: () => void }) {
  const { data } = useAsync(async () => (await getData()).getReceipt(id), [id])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!data) return <p className="muted small">Carico…</p>
  async function remove() {
    setBusy(true)
    try {
      await (await getData()).deleteReceipt(id)
      onDeleted()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  const pant = data.lines.filter((l) => l.is_pant).reduce((s, l) => s + l.line_total, 0)
  return (
    <table className="d-table">
      <tbody>
        {data.lines.map((l) => {
          const it = d.item(l.item_id)
          const ppu = it && !l.is_pant ? pricePerUnit(l.line_total, l.quantity, l.unit_size) : null
          return (
            <tr key={l.id} className={l.is_pant ? 'muted' : ''}>
              <td>
                {it && !l.is_pant ? <Link to={`/statistiche/voce/${it.id}`}>{it.name}</Link> : l.is_pant ? 'Pant' : <span className="muted">non assegnato</span>}
                <div className="muted small">{l.quantity > 1 ? `${l.quantity} × ` : ''}{l.raw_name}</div>
              </td>
              <td className="num">{kr2(l.line_total)}{ppu !== null && <div className="muted small">{perUnit(ppu, it!.unit)}</div>}</td>
            </tr>
          )
        })}
        {pant > 0 && <tr><td colSpan={2} className="muted small">Pant {kr2(pant)} escluso dalla spesa (lo riprendi alla macchinetta).</td></tr>}
      </tbody>
      <tfoot>
        <tr><td colSpan={2}>
          {err && <p className="error small" role="alert">Non cancellato: {err}</p>}
          {confirm ? (
            <div className="d-row">
              <span className="small">Cancellare lo scontrino e i suoi prezzi?</span>
              <span className="row">
                <button className="btn" onClick={() => setConfirm(false)} disabled={busy}>No</button>
                <button className="btn btn-danger" onClick={remove} disabled={busy}>{busy ? 'Cancello…' : 'Sì, cancella'}</button>
              </span>
            </div>
          ) : (
            <div className="d-row">
              <Link className="d-link" to={`/scontrini/${id}`}>Dettagli e coinquilini</Link>
              <button className="d-link d-danger" onClick={() => setConfirm(true)}>Cancella scontrino</button>
            </div>
          )}
        </td></tr>
      </tfoot>
    </table>
  )
}
