import { Link } from 'react-router-dom'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'
import { getData } from '../../data'
import { QueueBanner } from './QueueBanner'

export function ReceiptList() {
  const { data, reload } = useAsync(async () => {
    const ds = await getData()
    const [receipts, chains] = await Promise.all([ds.listReceipts(), ds.listChains()])
    return { receipts, chains: new Map(chains.map((c) => [c.id, c])) }
  }, [])
  return (
    <section className="page">
      <header className="page-head">
        <h1>Scontrini</h1>
        <Link className="btn btn-primary" to="/scontrini/nuovo">Scansiona</Link>
      </header>
      <QueueBanner onSent={reload} />
      {data && data.receipts.length === 0 && <p className="muted">Ancora nessuno scontrino.</p>}
      <ul className="list">
        {data?.receipts.map((r) => {
          const chain = data.chains.get(r.chain_id)
          return (
            <li key={r.id}>
              <Link to={`/scontrini/${r.id}`} className="card row receipt-link">
              <span className="chip" style={{ background: chain?.color }}>{chain?.name ?? r.chain_id}</span>
              <span className="grow">{new Date(r.purchased_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</span>
              <strong>{formatNOK(r.total)}</strong>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
