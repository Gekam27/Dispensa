import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { balances } from '../../domain/flatmates'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'

/** #/coinquilini — chi deve cosa per le righe condivise, e gestione dei coinquilini. */
export function FlatmatesPage() {
  const [name, setName] = useState('')
  const { data, reload } = useAsync(async () => {
    const ds = await getData()
    const [flatmates, shares, spend] = await Promise.all([ds.listFlatmates(), ds.listLineShares(), ds.listLineSpend()])
    const lineIds = new Set(shares.map((s) => s.receipt_line_id))
    const lines = spend.filter((l) => lineIds.has(l.line_id)).map((l) => ({ ...l, id: l.line_id }))
    return { flatmates, owed: balances(lines, shares) }
  }, [])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await (await getData()).saveFlatmate({ name: name.trim() })
    setName('')
    reload()
  }
  async function settle(id: string) {
    await (await getData()).settleFlatmate(id, new Date().toISOString())
    reload()
  }
  async function archive(id: string, archived: boolean, n: string) {
    await (await getData()).saveFlatmate({ id, name: n, archived })
    reload()
  }

  const active = data?.flatmates.filter((f) => !f.archived) ?? []
  const archived = data?.flatmates.filter((f) => f.archived) ?? []
  return (
    <section className="page">
      <h1>Coinquilini</h1>
      <p className="muted small">Dividi una riga dal dettaglio di uno scontrino: qui vedi quanto ti deve ognuno.</p>
      <ul className="list">
        {active.map((f) => {
          const b = data!.owed.get(f.id)
          return (
            <li key={f.id} className="card stack">
              <div className="row">
                <strong className="grow">{f.name}</strong>
                <span className={b?.open ? 'owed' : 'muted'}>{b?.open ? `ti deve ${formatNOK(b.open)}` : 'in pari'}</span>
              </div>
              {b && (
                <ul className="mini">
                  {b.lines.slice(0, 8).map((l) => (
                    <li key={l.lineId} className="row small">
                      <Link className="grow" to={`/scontrini/${l.receiptId}`}>{l.name}</Link>
                      <span>{formatNOK(l.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="row">
                {b && <button className="btn btn-primary" onClick={() => settle(f.id)}>Ha pagato tutto</button>}
                <button className="btn" onClick={() => archive(f.id, true, f.name)}>Non vive più qui</button>
              </div>
            </li>
          )
        })}
      </ul>
      <form className="row" onSubmit={add}>
        <label className="field grow">Nuovo coinquilino<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" /></label>
        <button className="btn" style={{ alignSelf: 'flex-end' }}>Aggiungi</button>
      </form>
      {archived.length > 0 && (
        <details>
          <summary className="muted small">Ex coinquilini ({archived.length})</summary>
          <ul className="list">
            {archived.map((f) => (
              <li key={f.id} className="row small">
                <span className="grow">{f.name}</span>
                <button className="btn" onClick={() => archive(f.id, false, f.name)}>Ripristina</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
