import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { formatNOK } from '../../domain/money'
import { shrinkReports } from '../../domain/savings/shrink'
import { explainDeal, VERDICT_LABEL, type DealVerdict } from '../../domain/savings/trueDeal'
import { useAsync } from '../../ui/hooks'
import { loadSavingsData } from './data'
import { dealsFromHistory } from './deals'
import './savings.css'

const SECTIONS: { verdict: DealVerdict[]; title: string; hint: string }[] = [
  { verdict: ['finto'], title: 'Finti sconti', hint: 'Prezzo alzato nelle settimane prima e poi "scontato" a quello di sempre.' },
  { verdict: ['minimo', 'vero'], title: 'Sconti veri', hint: 'Almeno il 10% sotto il prezzo solito. Col minimo di 90 giorni conviene fare scorta.' },
  { verdict: ['rincaro'], title: 'Più cari del solito', hint: 'Almeno il 10% sopra il prezzo solito: se puoi aspetta o cambia prodotto.' },
]

/** #/prezzi/vero-sconto — finti sconti, sconti veri, rincari e confezioni rimpicciolite. */
export function VeroSconto() {
  const { data, error } = useAsync(async () => {
    const ds = await getData()
    const [items, chains, savings] = await Promise.all([ds.listItems(), ds.listChains(), loadSavingsData()])
    return { items, chains, ...savings }
  }, [])
  const [chain, setChain] = useState('')

  const view = useMemo(() => {
    if (!data) return null
    const deals = dealsFromHistory(data.history).filter((d) => !chain || d.chainId === chain)
    return { deals, shrink: shrinkReports(data.sizeChanges) }
  }, [data, chain])

  if (error) return <section className="page"><p className="error">{error.message}</p></section>
  if (!data || !view) return <section className="page"><p className="muted">Carico…</p></section>

  const product = new Map(data.products.map((p) => [p.id, p]))
  const item = new Map(data.items.map((i) => [i.id, i]))
  const chainName = (id: string) => data.chains.find((c) => c.id === id)?.name ?? id
  const usedChains = [...new Set(data.history.map((h) => h.chain_id))]

  return (
    <section className="page">
      <header className="page-head">
        <h1>Vero sconto?</h1>
        <Link to="/prezzi" className="small">Prezzi</Link>
      </header>
      <p className="muted small">
        Confronto il prezzo di oggi con gli ultimi 90 giorni di Kassalapp, prodotto per prodotto.
      </p>
      {data.history.length === 0 && (
        <p className="banner">
          Ancora nessuno storico: arriva col prossimo sync dei prezzi (ogni mattina). Serve la migrazione 0005 in Supabase.
        </p>
      )}
      {usedChains.length > 1 && (
        <div className="row wrap" role="group" aria-label="Catena">
          <button className={'pill' + (chain === '' ? ' on' : '')} aria-pressed={chain === ''} onClick={() => setChain('')}>Tutte</button>
          {usedChains.map((c) => (
            <button key={c} className={'pill' + (chain === c ? ' on' : '')} aria-pressed={chain === c} onClick={() => setChain(c)}>{chainName(c)}</button>
          ))}
        </div>
      )}

      {SECTIONS.map((s) => {
        const rows = view.deals
          .filter((d) => s.verdict.includes(d.analysis.verdict))
          .sort((a, b) => Math.abs(b.analysis.pctVsUsual) - Math.abs(a.analysis.pctVsUsual))
        if (!rows.length) return null
        return (
          <div key={s.title} className="card stack">
            <h2>{s.title} <span className="muted small">({rows.length})</span></h2>
            <p className="muted small">{s.hint}</p>
            <ul className="list">
              {rows.slice(0, 30).map((d) => {
                const p = product.get(d.productId)
                return (
                  <li key={`${d.productId}|${d.chainId}`} className={`deal deal-${d.analysis.verdict}`}>
                    <div className="row">
                      <strong className="grow">{p?.name ?? 'Prodotto'}</strong>
                      <span className="verdict">{VERDICT_LABEL[d.analysis.verdict]}</span>
                    </div>
                    <span className="muted small">
                      {chainName(d.chainId)}{p && item.get(p.item_id) ? ` · ${item.get(p.item_id)!.name}` : ''}
                    </span>
                    <span className="small">{explainDeal(d.analysis, formatNOK)}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}

      {view.shrink.length > 0 && (
        <div className="card stack">
          <h2>Confezioni rimpicciolite</h2>
          <p className="muted small">Stesso prodotto, meno dentro. Conta il prezzo al kg/l.</p>
          <ul className="list">
            {view.shrink.map((r) => {
              const p = product.get(r.productId)
              const u = r.change.unit ?? ''
              return (
                <li key={r.productId + r.change.detected_at} className="deal deal-rincaro">
                  <div className="row">
                    <strong className="grow">{p?.name ?? 'Prodotto'}</strong>
                    <span className="verdict">−{r.sizeLossPct}% contenuto</span>
                  </div>
                  <span className="small">
                    Da {r.change.old_size} a {r.change.new_size} {u}
                    {r.change.price_before != null && r.change.price_after != null && (
                      <> · prezzo {formatNOK(r.change.price_before)} → {formatNOK(r.change.price_after)}</>
                    )}
                    {r.unitPriceRisePct != null && <> · al {u} costa il {r.unitPriceRisePct}% in più</>}
                  </span>
                  {r.hidden && <span className="muted small">Il prezzo sul cartellino è rimasto uguale: rincaro nascosto.</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {data.history.length > 0 && !view.deals.some((d) => d.analysis.verdict !== 'normale') && !view.shrink.length && (
        <p className="muted">Nessuna sorpresa: i prezzi sono quelli di sempre.</p>
      )}
    </section>
  )
}
