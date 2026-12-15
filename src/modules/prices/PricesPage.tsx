import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type Chain, type Item } from '../../data'
import { chainChip, formatNOK } from '../../domain/money'
import { buildPriceTable, cheapestByItem } from '../../domain/prices/baseline'
import { planShopping, type ListEntry } from '../../domain/prices/shoppingPlan'
import { useAsync } from '../../ui/hooks'
import { Alternatives } from './Alternatives'
import './prices.css'

const LIST_KEY = 'dispensa.lista'
const CHAINS_KEY = 'dispensa.catene-lista'
const UNIT_LABEL = { kg: 'kg', l: 'l', pz: 'pz' } as const

function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })

export function PricesPage() {
  const { data, error } = useAsync(async () => {
    const ds = await getData()
    const [items, chains, current, loyalty, settings] = await Promise.all([
      ds.listItems(), ds.listChains(), ds.listCurrentPrices(), ds.listLoyalty(), ds.getSettings(),
    ])
    return { items: items.filter((i) => !i.archived), chains, table: buildPriceTable(current, chains, loyalty), settings }
  }, [])

  if (error) return <section className="page"><h1>Prezzi</h1><p className="error">{error.message}</p></section>
  if (!data) return <section className="page"><h1>Prezzi</h1></section>

  const chainById = new Map(data.chains.map((c) => [c.id, c]))
  const itemById = new Map(data.items.map((i) => [i.id, i]))
  const cheapest = cheapestByItem(data.table)
  const priced = data.items.filter((i) => cheapest.has(i.id)).sort((a, b) => a.name.localeCompare(b.name, 'it'))
  return <PricesView data={data} chainById={chainById} itemById={itemById} cheapest={cheapest} priced={priced} />
}

function PricesView({ data, chainById, itemById, cheapest, priced }: {
  data: { items: Item[]; chains: Chain[]; table: ReturnType<typeof buildPriceTable>; settings: { second_store_min_saving: number } }
  chainById: Map<string, Chain>
  itemById: Map<string, Item>
  cheapest: ReturnType<typeof cheapestByItem>
  priced: Item[]
}) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const shown = needle
    ? priced.filter((i) => i.name.toLowerCase().includes(needle) || i.search_terms.some((t) => t.toLowerCase().includes(needle)))
    : priced

  return (
    <section className="page stack">
      <h1>Prezzi</h1>
      <nav className="row wrap small" aria-label="Controlli prezzi">
        <Link className="pill" to="/prezzi/vero-sconto">🔍 Vero sconto?</Link>
        <Link className="pill" to="/domenica">🕰️ Tassa della domenica</Link>
      </nav>
      <Link className="card row" to="/cucina"><span className="grow">🍝 Cosa cucino con i prezzi di questa settimana?</span><span aria-hidden="true">›</span></Link>
      <ShoppingList
        items={priced}
        chains={data.chains.filter((c) => [...data.table.values()].some((row) => row.has(c.id)))}
        chainById={chainById}
        itemById={itemById}
        table={data.table}
        minSaving={data.settings.second_store_min_saving}
      />
      <div className="card stack">
        <h2>Dove costa meno</h2>
        <p className="muted small">Prezzo vero al kg, al litro o al pezzo, già meno il bonus fedeltà. Lo scontrino vince sempre sul prezzo di Kassalapp.</p>
        {priced.length === 0 && <p className="muted">Ancora nessun prezzo. Arriveranno dagli scontrini e dal sync giornaliero.</p>}
        {priced.length > 0 && (
          <input type="search" aria-label="Cerca una voce" placeholder="Cerca… (riso, pollo)" value={q} onChange={(e) => setQ(e.target.value)} />
        )}
        {needle && shown.length === 0 && <p className="muted">Nessuna voce con prezzi per “{q.trim()}”.</p>}
        <ul className="list">
          {shown.map((item) => {
            const best = cheapest.get(item.id)!
            const chain = chainById.get(best.chainId)
            const others = [...(data.table.get(item.id)?.values() ?? [])].map((p) => p.realPerUnit)
            const worst = Math.max(...others)
            const saving = others.length > 1 && worst > 0 ? Math.round((1 - best.realPerUnit / worst) * 100) : 0
            return (
              <li key={item.id} className="row">
                <Link className="grow price-name" to={`/statistiche/voce/${item.id}`}>
                  {item.name}
                  {saving >= 5 && <span className="muted small" style={{ display: 'block' }}>−{saving}% sulla più cara</span>}
                </Link>
                <span className="chip" style={chainChip(chain?.color)}>{chain?.name ?? best.chainId}</span>
                <span className="stack" style={{ gap: 0, textAlign: 'right' }}>
                  <strong>{formatNOK(best.realPerUnit)}/{UNIT_LABEL[item.unit]}</strong>
                  <span className="muted small">
                    {best.source === 'receipt' ? 'scontrino' : 'Kassalapp'} · {shortDate(best.observedAt)}{best.stale ? ' · vecchio' : ''}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <Alternatives items={itemById} chainById={chainById} />
    </section>
  )
}

function ShoppingList(props: {
  items: Item[]
  chains: Chain[]
  chainById: Map<string, Chain>
  itemById: Map<string, Item>
  table: ReturnType<typeof buildPriceTable>
  minSaving: number
}) {
  const { items, chains, chainById, itemById, table, minSaving } = props
  const [list, setList] = useState<ListEntry[]>(() => stored(LIST_KEY, []))
  const [chosen, setChosen] = useState<string[]>(() => stored(CHAINS_KEY, chains.map((c) => c.id)))
  const [pick, setPick] = useState('')
  const [qty, setQty] = useState('1')

  const update = (next: ListEntry[]) => {
    setList(next)
    localStorage.setItem(LIST_KEY, JSON.stringify(next))
  }
  const toggleChain = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]
    setChosen(next)
    localStorage.setItem(CHAINS_KEY, JSON.stringify(next))
  }

  const usable = useMemo(() => chosen.filter((id) => chainById.has(id)), [chosen, chainById])
  const plan = useMemo(
    () => (list.length && usable.length ? planShopping(list, table, { minSavingPerExtraStore: minSaving, chainIds: usable }) : null),
    [list, table, minSaving, usable],
  )

  function add() {
    const n = Number(qty.replace(',', '.'))
    if (!pick || !(n > 0)) return
    update([...list.filter((e) => e.itemId !== pick), { itemId: pick, qty: n }])
    setPick('')
    setQty('1')
  }

  return (
    <div className="card stack">
      <h2>Lista della spesa</h2>
      <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); add() }}>
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Voce">
          <option value="">Aggiungi una voce…</option>
          {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({UNIT_LABEL[i.unit]})</option>)}
        </select>
        <div className="row">
          <input className="grow" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={`Quantità${pick && itemById.get(pick) ? ' in ' + UNIT_LABEL[itemById.get(pick)!.unit] : ''}`} />
          <button className="btn btn-primary" disabled={!pick}>Aggiungi</button>
        </div>
      </form>

      <details>
        <summary className="muted small">Catene dove vai ({usable.length})</summary>
        {chains.map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggleChain(c.id)} /> {c.name}
          </label>
        ))}
      </details>

      {plan && (
        <>
          <p className="small">{plan.reason}</p>
          {plan.recommended.stores.map((s) => {
            const chain = chainById.get(s.chainId)
            return (
              <div key={s.chainId} className="stack" style={{ gap: 4 }}>
                <div className="row">
                  <span className="chip" style={chainChip(chain?.color)}>{chain?.name ?? s.chainId}</span>
                  <span className="grow" />
                  <strong>{formatNOK(s.subtotal)}</strong>
                </div>
                <ul className="list" style={{ gap: 2 }}>
                  {s.lines.map((l) => {
                    const item = itemById.get(l.itemId)
                    return (
                      <li key={l.itemId} className="row small">
                        <button className="btn" style={{ padding: '0 12px' }} aria-label={`Togli ${item?.name ?? ''} dalla lista`} onClick={() => update(list.filter((e) => e.itemId !== l.itemId))}>×</button>
                        <span className="grow">{item?.name} · {l.qty} {item ? UNIT_LABEL[item.unit] : ''}</span>
                        <span className={l.estimated || l.stale ? 'muted' : ''}>{l.estimated ? '≈ ' : ''}{formatNOK(l.cost)}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
          <div className="row">
            <strong className="grow">Totale</strong>
            <strong>{formatNOK(plan.recommended.total)}</strong>
          </div>
          {plan.recommended.estimatedLines > 0 && <p className="muted small">≈ = nessun prezzo in quella catena, stimato dalla media delle altre.</p>}
          {plan.unpriced.length > 0 && (
            <p className="muted small">Senza prezzo: {plan.unpriced.map((id) => itemById.get(id)?.name ?? id).join(', ')}.</p>
          )}
        </>
      )}
      {list.length > 0 && <button className="btn" onClick={() => update([])}>Svuota lista</button>}
    </div>
  )
}
