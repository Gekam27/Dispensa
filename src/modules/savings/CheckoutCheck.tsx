import type { Receipt, ReceiptLine } from '../../data'
import { formatNOK } from '../../domain/money'
import { checkReceipt, totalExcess } from '../../domain/savings/checkout'
import { useAsync } from '../../ui/hooks'
import { loadSavingsData } from './data'
import './savings.css'

/** Controllo cassa sullo scontrino: doppie battiture e prezzi sopra lo scaffale. */
export function CheckoutCheck({ receipt, lines }: { receipt: Receipt; lines: ReceiptLine[] }) {
  const { data } = useAsync(async () => {
    const s = await loadSavingsData()
    return { issues: checkReceipt(receipt, lines, s.products, s.history), hasHistory: s.history.length > 0 }
  }, [receipt.id, lines.length])
  if (!data) return null
  if (!data.issues.length) {
    return <p className="small cassa-ok">✓ Controllo cassa: nessuna doppia battitura{data.hasHistory ? ' né prezzo sopra lo scaffale' : ''}.</p>
  }
  return (
    <div className="card stack cassa" role="status">
      <div className="row">
        <h2 className="grow">Controllo cassa</h2>
        <strong className="owed">fino a {formatNOK(totalExcess(data.issues))}</strong>
      </div>
      <ul className="mini">
        {data.issues.map((i) => (
          <li key={i.kind + i.lineIds.join()} className="small">
            {i.kind === 'doppia' ? '⚠️ ' : i.kind === 'sovrapprezzo' ? '💸 ' : '🔎 '}
            {i.message}
          </li>
        ))}
      </ul>
      <p className="muted small">Mostra lo scontrino al servizio clienti: di solito rimborsano la differenza sul momento.</p>
    </div>
  )
}
