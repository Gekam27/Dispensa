import { useMemo } from 'react'
import { fetchSsbFood, personalInflation, ssbChange } from '../../domain/inflation'
import { useAsync } from '../../ui/hooks'
import type { DashData } from './useDashboard'

const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`
const monthName = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' })

/** Statistiche › "La tua inflazione": il tuo carrello contro l'indice ufficiale del cibo (SSB). */
export function Inflation({ d }: { d: DashData }) {
  const mine = useMemo(() => personalInflation(d.lines), [d])
  const { data: ssb } = useAsync(() => (mine ? fetchSsbFood() : Promise.resolve(new Map<string, number>())), [mine])
  const official = mine && ssb ? ssbChange(ssb, mine.baseFrom) : null

  return (
    <section className="card" aria-labelledby="d-infl">
      <h2 id="d-infl">La tua inflazione</h2>
      {!mine ? (
        <p className="muted small">Servono almeno 3 mesi di scontrini con le stesse voci per vedere come cambiano i tuoi prezzi.</p>
      ) : (
        <>
          <div className="d-hero">{pct(mine.pct)} <span className="muted">in {mine.months} mesi</span></div>
          <p className="small">
            Quanto sono cambiati i prezzi al kg/l/pz delle {mine.items} voci che compri davvero, pesati su quanto ci spendi.
          </p>
          {official ? (
            <p className="small">
              Cibo in Norvegia (SSB) da {monthName(official.fromMonth)} a {monthName(official.toMonth)}: <b>{pct(official.pct)}</b>.{' '}
              {mine.pct < official.pct ? 'Stai facendo meglio della media.' : mine.pct > official.pct ? 'I tuoi prezzi salgono più della media.' : ''}
            </p>
          ) : ssb ? <p className="muted small">Il dato ufficiale SSB ora non è raggiungibile.</p> : null}
          {mine.movers.length > 0 && (
            <p className="muted small">
              Cambiate di più: {mine.movers.map((m) => `${d.item(m.item_id)?.name ?? '?'} ${pct(m.pct)}`).join(', ')}.
            </p>
          )}
        </>
      )}
    </section>
  )
}
