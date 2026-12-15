import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ghostBasket } from '../../domain/home'
import { kr } from '../dashboard/format'
import { useHome, type HomeData } from './useHome'
import './home.css'

/** Spesa fantasma: lo stesso carrello dell'ultimo anno, comprato sempre dove costava meno. */
export function Ghost() {
  const { data } = useHome()
  return (
    <section className="page">
      <div className="page-head"><Link to="/">‹ Home</Link></div>
      <h1>Spesa fantasma</h1>
      {data ? <GhostBody d={data} /> : <p className="muted">Carico…</p>}
    </section>
  )
}

function GhostBody({ d }: { d: HomeData }) {
  const [now] = useState(() => new Date())
  const g = useMemo(() => ghostBasket(d.lines, d.prices, now), [d, now])
  if (!g.actual) return <p className="muted">Ancora nessuno scontrino: scansionane qualcuno e qui vedrai quanto potevi risparmiare.</p>
  const partial = g.coveredDays < 330
  return (
    <>
      <div className="card hero">
        <span className="muted small">{partial ? `Negli ultimi ${g.coveredDays} giorni` : "Nell'ultimo anno"} hai lasciato sul tavolo</span>
        <strong className="big">{kr(g.loss)}</strong>
        <div className="h-ghost-bars" aria-hidden="true">
          <span style={{ width: '100%' }}>Tu: {kr(g.actual)}</span>
          <span className="ghost" style={{ width: `${(g.ghost / g.actual) * 100}%` }}>Fantasma: {kr(g.ghost)}</span>
        </div>
        {partial && <span className="muted small">Di questo passo sono circa <b>{kr(g.yearly)}</b> in un anno.</span>}
        <p className="muted small">Il fantasma compra le stesse cose, nelle stesse quantità, ma sempre dove costavano meno al kg/l/pz (nei tuoi scontrini e nei prezzi online, entro 3 settimane). Non conta i tragitti: è il massimo che potevi risparmiare.</p>
      </div>

      {g.byItem.length > 0 && (
        <div className="card">
          <h2>Dove perdi di più</h2>
          <ul className="d-list">
            {g.byItem.slice(0, 8).map((x) => (
              <li key={x.item_id}>
                <Link to={`/statistiche/voce/${x.item_id}`} className="d-li-link">
                  <div><b>{d.itemName(x.item_id)}</b><div className="muted small">{x.count} volte · di solito costava meno da {d.chainName(x.bestChain)}</div></div>
                  <span className="num">{kr(x.loss)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {g.byChain.length > 0 && (
        <div className="card">
          <h2>Dove hai pagato di più</h2>
          <ul className="d-list">
            {g.byChain.map((c) => (
              <li key={c.chain_id} className="d-li-link"><span>{d.chainName(c.chain_id)}</span><span className="num">{kr(c.loss)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
