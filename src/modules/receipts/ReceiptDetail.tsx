import { Link, useNavigate, useParams } from 'react-router-dom'
import { getData, type LineShare } from '../../data'
import { equalShares, myPart } from '../../domain/flatmates'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'
import { CheckoutCheck } from '../savings/CheckoutCheck'

/** #/scontrini/:id — righe dello scontrino; ogni riga si può dividere con i coinquilini. */
export function ReceiptDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, reload } = useAsync(async () => {
    const ds = await getData()
    const [r, chains, flatmates, shares] = await Promise.all([ds.getReceipt(id), ds.listChains(), ds.listFlatmates(), ds.listLineShares()])
    return { r, chain: chains.find((c) => c.id === r?.receipt.chain_id), flatmates: flatmates.filter((f) => !f.archived), shares }
  }, [id])

  if (!data) return <section className="page"><p className="muted">Carico…</p></section>
  if (!data.r) return <section className="page"><p>Scontrino non trovato.</p><Link to="/scontrini">Torna agli scontrini</Link></section>
  const { receipt, lines } = data.r
  const sharesOf = (lineId: string) => data.shares.filter((s) => s.receipt_line_id === lineId)

  async function toggle(lineId: string, flatmateId: string, current: LineShare[]) {
    const ids = current.map((s) => s.flatmate_id)
    const next = ids.includes(flatmateId) ? ids.filter((x) => x !== flatmateId) : [...ids, flatmateId]
    await (await getData()).setLineShares(lineId, equalShares(next))
    reload()
  }

  return (
    <section className="page">
      <button className="btn-text" onClick={() => navigate(-1)} style={{ alignSelf: 'flex-start' }}>‹ Indietro</button>
      <header className="page-head">
        <h1>{data.chain?.name ?? receipt.chain_id}</h1>
        <strong>{formatNOK(receipt.total)}</strong>
      </header>
      <p className="muted small">
        {new Date(receipt.purchased_at).toLocaleString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
        {receipt.pant > 0 && <> · pant restituito {formatNOK(receipt.pant)}</>}
      </p>
      <CheckoutCheck receipt={receipt} lines={lines} />
      {data.flatmates.length === 0 && (
        <p className="muted small">Per dividere una riga con chi vive con te, <Link to="/coinquilini">aggiungi i coinquilini</Link>.</p>
      )}
      <ul className="list">
        {lines.map((l) => {
          const sh = sharesOf(l.id)
          return (
            <li key={l.id} className="card stack line-share">
              <div className="row">
                <span className="grow">{l.is_pant ? 'Pant' : l.raw_name}</span>
                <strong>{formatNOK(l.line_total)}</strong>
              </div>
              {!l.is_pant && data.flatmates.length > 0 && (
                <div className="row wrap" role="group" aria-label={`Dividi ${l.raw_name}`}>
                  {data.flatmates.map((f) => {
                    const on = sh.some((s) => s.flatmate_id === f.id)
                    return (
                      <button key={f.id} className={'pill' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(l.id, f.id, sh)}>
                        {f.name}
                      </button>
                    )
                  })}
                  {sh.length > 0 && <span className="muted small">la tua parte {formatNOK(myPart(l.line_total, sh))}</span>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
