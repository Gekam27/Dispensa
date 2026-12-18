import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { getData } from '../../data'
import { simbolo } from '../../domain/currency'
import { cheapestFirst } from '../../domain/dashboard'
import { useAsync } from '../../ui/hooks'
import { LineChart } from './charts/LineChart'
import { ago, monthShort, perUnit } from './format'
import type { DashData } from './useDashboard'

export function ItemDetail({ d }: { d: DashData }) {
  const { itemId = '' } = useParams()
  const item = d.item(itemId)
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [current, history] = await Promise.all([ds.listCurrentPrices(itemId), ds.listPriceHistory(itemId)])
    return { current: cheapestFirst(current), history }
  }, [itemId])
  const [scope, setScope] = useState<'mine' | 'all' | null>(null)
  const [table, setTable] = useState(false)
  if (!item) return <p className="muted">Voce non trovata.</p>
  if (!data) return <p className="muted">Carico…</p>

  const { current, history } = data
  const boughtAt = new Set(history.filter((h) => h.source === 'receipt').map((h) => h.chain_id))
  const onlyMine = (scope ?? (boughtAt.size ? 'mine' : 'all')) === 'mine'
  const best = current[0]?.price_per_unit ?? 0
  const lastMine = [...history].reverse().find((h) => h.source === 'receipt')
  const chainIds = [...new Set(history.map((h) => h.chain_id))].filter((c) => !onlyMine || boughtAt.has(c))
  const t = (iso: string) => Date.parse(iso.length === 10 ? iso + 'T12:00:00' : iso)
  const series = chainIds.map((c) => ({
    id: c, name: d.chainName(c), color: d.chainColor(c),
    points: history.filter((h) => h.chain_id === c).map((h) => ({ t: t(h.observed_at), v: h.price_per_unit, hollow: h.source === 'api' })),
  }))
  const u = item.unit === 'pz' ? 'pezzo' : item.unit

  return (
    <>
      <section className="card">
        <div className="muted small">{d.categoryName(item.category_id)} · prezzo per {u}</div>
        <h2 className="d-title">{item.name}</h2>
        {lastMine && (
          <p className="small">Ultimo acquisto: <b>{perUnit(lastMine.price_per_unit, item.unit)}</b> da {d.chainName(lastMine.chain_id)}, {ago(t(lastMine.observed_at))}
            {lastMine.price_per_unit > best * 1.02 && <> · il prezzo più basso noto oggi è {Math.round((1 - best / lastMine.price_per_unit) * 100)}% in meno</>}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Dove costa meno</h2>
        <ol className="d-rank">
          {current.map((p, i) => (
            <li key={p.chain_id} className={i === 0 ? 'best' : ''}>
              <span className="d-rank-name"><i className="d-dot" style={{ background: d.chainColor(p.chain_id) }} />{d.chainName(p.chain_id)}
                {i === 0 && <span className="d-pill good">più economico</span>}
              </span>
              <span className="num d-right">
                {perUnit(p.price_per_unit, item.unit)}
                <div className="muted small">
                  {i > 0 && <>+{Math.round((p.price_per_unit / best - 1) * 100)}% · </>}
                  {p.source === 'receipt' ? 'tuo scontrino' : p.source === 'base' ? 'prezzo base' : 'listino'}, {ago(t(p.observed_at))}
                </div>
              </span>
            </li>
          ))}
          {current.length === 0 && <li className="muted">Ancora nessun prezzo.</li>}
        </ol>
      </section>

      <section className="card">
        <div className="d-row">
          <h2>Storico prezzi</h2>
          <div className="d-seg small" role="group" aria-label="Catene nel grafico">
            <button aria-pressed={onlyMine} disabled={!boughtAt.size} onClick={() => setScope('mine')}>Dove compro</button>
            <button aria-pressed={!onlyMine} onClick={() => setScope('all')}>Tutte</button>
          </div>
        </div>
        <LineChart series={series} format={(v) => v.toFixed(v < 10 ? 1 : 0)} dateFmt={monthShort} />
        <ul className="d-legend">
          {series.map((s) => <li key={s.id}><i className="d-dot" style={{ background: s.color }} />{s.name}</li>)}
          <li className="muted">● scontrino ○ listino</li>
        </ul>
        <button className="d-link" onClick={() => setTable((v) => !v)}>{table ? 'Nascondi tabella' : 'Mostra come tabella'}</button>
        {table && (
          <table className="d-table">
            <thead><tr><th>Data</th><th>Catena</th><th className="num">{simbolo('spesa')}/{item.unit}</th></tr></thead>
            <tbody>
              {[...history].reverse().filter((h) => chainIds.includes(h.chain_id)).map((h) => (
                <tr key={h.id}><td>{new Date(t(h.observed_at)).toLocaleDateString('it-IT')}</td><td>{d.chainName(h.chain_id)}{h.source === 'api' && <span className="muted"> (listino)</span>}</td><td className="num">{h.price_per_unit.toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
