import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { formatMoney0 } from '../../domain/currency'
import { formatNOK } from '../../domain/money'
import { buildPriceTable } from '../../domain/prices/baseline'
import type { ListEntry } from '../../domain/prices/shoppingPlan'
import { describeOpening, hhmm, isClosedDay, norwegianHoliday, osloTime } from '../../domain/savings/openingHours'
import { sundayTax } from '../../domain/savings/sundayTax'
import { useAsync } from '../../ui/hooks'
import { loadSavingsData } from './data'
import { typicalWeek } from './deals'
import './savings.css'

const LIST_KEY = 'dispensa.lista' // la lista della spesa della pagina Prezzi

function storedList(): ListEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]') as ListEntry[]
  } catch {
    return []
  }
}

/** #/domenica — quanto costa comprare adesso nel negozio aperto invece che domani nel più conveniente. */
export function Domenica() {
  const { data, error } = useAsync(async () => {
    const ds = await getData()
    const since = new Date(new Date().getTime() - 28 * 86_400_000).toISOString()
    const [items, chains, current, loyalty, savings, recent] = await Promise.all([
      ds.listItems(), ds.listChains(), ds.listCurrentPrices(), ds.listLoyalty(), loadSavingsData(), ds.listLineSpend({ from: since }),
    ])
    return { items, chains, table: buildPriceTable(current, chains, loyalty), stores: savings.stores, recent }
  }, [])

  const [now, setNow] = useState(() => osloTime(new Date()))
  useEffect(() => {
    const t = setInterval(() => setNow(osloTime(new Date())), 60_000)
    return () => clearInterval(t)
  }, [])
  const view = useMemo(() => {
    if (!data) return null
    const mine = storedList()
    const list = mine.length ? mine : typicalWeek(data.recent)
    return { fromList: mine.length > 0, list, tax: sundayTax(list, data.table, data.stores, now) }
  }, [data, now])

  if (error) return <section className="page"><p className="error">{error.message}</p></section>
  if (!data || !view) return <section className="page"><p className="muted">Carico…</p></section>

  const { tax, list } = view
  const itemName = (id: string) => data.items.find((i) => i.id === id)?.name ?? 'Voce'
  const holiday = norwegianHoliday(now.day)
  const closed = isClosedDay(now.day)
  const same = tax.bestNow && tax.bestLater && tax.bestNow.store.id === tax.bestLater.store.id

  return (
    <section className="page">
      <header className="page-head">
        <h1>Tassa della domenica</h1>
        <Link to="/prezzi" className="small">Prezzi</Link>
      </header>
      <p className="muted small">
        {holiday ? `Oggi è ${holiday}: i supermercati grandi sono chiusi. ` : closed ? 'Oggi è domenica: aprono solo i negozi piccoli. ' : ''}
        Quanto paghi in più comprando adesso nel negozio aperto invece di aspettare il più conveniente.
      </p>

      {data.stores.length === 0 ? (
        <p className="banner">
          Mancano i negozi vicino a casa. Aggiungi i secret DISPENSA_CASA_LAT e DISPENSA_CASA_LNG su GitHub e lancia
          "Sync negozi e orari" in Actions (serve la migrazione 0005 in Supabase).
        </p>
      ) : list.length === 0 ? (
        <p className="banner">Lista vuota. <Link to="/prezzi">Fai la lista della spesa</Link> e torna qui.</p>
      ) : !tax.bestNow ? (
        <div className="card stack">
          <h2>Adesso è tutto chiuso</h2>
          {tax.bestLater && (
            <p>Il più conveniente è {tax.bestLater.store.name}: apre {describeOpening(tax.bestLater.opening, now.day)}.</p>
          )}
        </div>
      ) : (
        <>
          <div className="card hero">
            <span className="muted">{view.fromList ? 'La tua lista' : 'Una settimana tipo (lista vuota)'}, comprata adesso</span>
            {same ? (
              <>
                <span className="tax">{formatMoney0(0)}</span>
                <span className="small">Il più conveniente, {tax.bestNow.store.name}, è aperto fino alle {hhmm(tax.bestNow.opening.closesAt)}. Vai pure.</span>
              </>
            ) : (
              <>
                <span className={'tax' + (tax.premium > 0 ? ' owed' : '')}>{tax.premium > 0 ? '+' : ''}{formatNOK(tax.premium)}</span>
                <span className="small">
                  {tax.bestNow.store.name} (aperto fino alle {hhmm(tax.bestNow.opening.closesAt)}) contro {tax.bestLater!.store.name},
                  che apre {describeOpening(tax.bestLater!.opening, now.day)}.
                </span>
              </>
            )}
          </div>

          {!same && tax.items.length > 0 && (
            <div className="card stack">
              <h2>Voce per voce</h2>
              <p className="muted small">Compra adesso solo quel che serve davvero: in cima le voci che costano di più oggi.</p>
              <ul className="mini">
                {tax.items.map((i) => (
                  <li key={i.itemId} className="row small">
                    <span className="grow">{itemName(i.itemId)}</span>
                    <span className="muted">{formatNOK(i.now)} / {formatNOK(i.later)}</span>
                    <strong className={i.premium > 0 ? 'owed' : 'tax-ok'}>{i.premium > 0 ? '+' : ''}{formatNOK(i.premium)}</strong>
                  </li>
                ))}
              </ul>
              {tax.unmatched.length > 0 && (
                <p className="muted small">Senza prezzo in uno dei due negozi: {tax.unmatched.map(itemName).join(', ')}.</p>
              )}
            </div>
          )}

          {tax.openNow.length > 1 && (
            <div className="card stack">
              <h2>Aperti adesso</h2>
              <ul className="mini">
                {tax.openNow.map((c) => (
                  <li key={c.store.id} className="row small">
                    <span className="grow">{c.store.name}{c.store.address ? <span className="muted"> · {c.store.address}</span> : null}</span>
                    <span className="muted">fino alle {hhmm(c.opening.closesAt)}</span>
                    <strong>{formatNOK(c.cost)}</strong>
                  </li>
                ))}
              </ul>
              <p className="muted small">Costo delle voci della lista che hanno un prezzo in quella catena, con il bonus fedeltà.</p>
            </div>
          )}
        </>
      )}
    </section>
  )
}
