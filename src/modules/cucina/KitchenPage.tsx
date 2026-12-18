import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import type { Chain } from '../../data'
import { weeklyMenu, shoppingFor, type MenuDish } from '../../domain/cucina/menu'
import { nonnaIndex, type NonnaRow } from '../../domain/cucina/nonna'
import type { IngredientPrice } from '../../domain/cucina/prices'
import type { DishKind } from '../../domain/cucina/recipes'
import type { ListEntry } from '../../domain/prices/shoppingPlan'
import { formatNOK } from '../../domain/money'
import { useAsync } from '../../ui/hooks'
import { followIngredient, loadKitchen, type Kitchen } from './load'
import './cucina.css'
import { Ink } from '../../ui/ink'

const KIND: Record<DishKind, string> = { primo: 'Primo', risotto: 'Risotto', zuppa: 'Zuppa', secondo: 'Secondo', unico: 'Piatto unico' }
const pct = (x: number) => `${x > 0 ? '−' : '+'}${Math.round(Math.abs(x) * 100)}%`
const LIST_KEY = 'dispensa.lista' // stessa lista della pagina Prezzi

function fmtQty(qty: number, unit: IngredientPrice['ingredient']['unit']) {
  if (unit === 'pz') return `${Math.ceil(qty * 10) / 10} pz`
  if (qty < 1) return `${Math.round(qty * 1000)} ${unit === 'kg' ? 'g' : 'ml'}`
  return `${Math.round(qty * 100) / 100} ${unit}`
}

/** #/cucina e #/cucina/nonna */
export function KitchenPage({ view }: { view: 'menu' | 'nonna' }) {
  const { data, error, reload } = useAsync(loadKitchen, [])
  return (
    <section className="page stack kitchen">
      <h1>Cucina</h1>
      <nav className="row seg" aria-label="Sezioni cucina">
        <NavLink end to="/cucina" className="pill"><Ink name="bowl" size={18} /> Menu</NavLink>
        <NavLink to="/cucina/nonna" className="pill"><Ink name="spoon" size={18} /> Indice Nonna</NavLink>
      </nav>
      {error && <p className="error">{error.message}</p>}
      {!data && !error && <p className="muted">Calcolo i prezzi…</p>}
      {data && (view === 'menu' ? <Menu k={data} /> : <Nonna k={data} reload={reload} />)}
    </section>
  )
}

function chainName(k: Kitchen, id: string | null) {
  return id ? (k.chainById.get(id) as Chain | undefined)?.name ?? id : null
}

function Menu({ k }: { k: Kitchen }) {
  const [portions, setPortions] = useState(2)
  const [added, setAdded] = useState<number | null>(null)
  const dishes = weeklyMenu(k.prices, { week: k.week })
  const shop = shoppingFor(dishes, portions, k.prices)
  const fromDrops = dishes.filter((d) => d.reason === 'calo').length

  const addToList = () => {
    let list: ListEntry[] = []
    try { list = JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]') as ListEntry[] } catch { /* lista rovinata: si riparte */ }
    let n = 0
    for (const s of shop) {
      const itemId = k.prices.get(s.id)!.itemId
      if (!itemId) continue
      const cur = list.find((e) => e.itemId === itemId)
      if (cur) cur.qty = Math.round((cur.qty + s.qty) * 1000) / 1000
      else list.push({ itemId, qty: Math.round(s.qty * 1000) / 1000 })
      n++
    }
    localStorage.setItem(LIST_KEY, JSON.stringify(list))
    setAdded(n)
  }

  return (
    <>
      <p className="muted small">
        Settimana {k.week}. {fromDrops
          ? `${fromDrops} piatti scelti perché i loro ingredienti costano meno del solito.`
          : 'Nessun calo di prezzo forte questa settimana: ecco i piatti più economici.'}
      </p>
      <ul className="list">
        {dishes.map((d) => <Dish key={d.recipe.id} d={d} k={k} />)}
      </ul>
      <div className="card stack">
        <div className="page-head">
          <h2>Spesa per il menu</h2>
          <label className="row small">Porzioni
            <select aria-label="Porzioni per piatto" value={portions} onChange={(e) => setPortions(Number(e.target.value))}>
              {[1, 2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <ul className="mini small">
          {shop.map((s) => (
            <li key={s.id} className="row">
              <span className="grow">{s.name} <span className="muted">{fmtQty(s.unit === 'pz' ? Math.ceil(s.qty) : s.qty, s.unit)}</span></span>
              <span className={s.estimated ? 'muted' : ''}>{s.estimated ? '≈ ' : ''}{formatNOK(s.cost)}</span>
            </li>
          ))}
        </ul>
        <div className="row"><strong className="grow">Totale</strong><strong>{formatNOK(shop.reduce((t, s) => t + s.cost, 0))}</strong></div>
        <p className="muted small">≈ = stima: quell'ingrediente non ha ancora un prezzo tuo. Le confezioni intere costano di più, ma il resto avanza in dispensa.</p>
        <button className="btn" onClick={addToList}><Ink name="basket" size={20} /> Metti nella lista della spesa</button>
        {added != null && (
          <p className="small" role="status">
            {added} voci aggiunte. <Link to="/prezzi">Apri la lista divisa per negozio</Link>
            {added < shop.length && <span className="muted"> (gli ingredienti senza voce restano fuori)</span>}
          </p>
        )}
      </div>
    </>
  )
}

function Dish({ d, k }: { d: MenuDish; k: Kitchen }) {
  return (
    <li className="card stack dish">
      <div className="page-head">
        <h2>{d.recipe.name}</h2>
        <span className="tag">{KIND[d.recipe.kind]}</span>
      </div>
      <span>
        <strong>{d.cost.known < 0.5 ? '≈ ' : ''}{formatNOK(d.cost.perPortion)}</strong> <span className="muted small">a porzione</span>
      </span>
      {d.drops.length > 0 && (
        <ul className="mini small">
          {d.drops.map((x) => (
            <li key={x.id}><span className="drop">{pct(x.drop)}</span> {x.name}{x.chainId && <span className="muted"> da {chainName(k, x.chainId)}</span>}</li>
          ))}
        </ul>
      )}
      <details>
        <summary className="muted small">Ingredienti per 1 porzione</summary>
        <ul className="mini small">
          {d.recipe.ingredients.map((x) => {
            const p = k.prices.get(x.id)!
            return <li key={x.id}>{p.ingredient.name} {fmtQty(x.qty, p.ingredient.unit)}</li>
          })}
        </ul>
      </details>
    </li>
  )
}

function Nonna({ k, reload }: { k: Kitchen; reload: () => void }) {
  const idx = nonnaIndex(k.prices, k.history, k.loyalty, k.today)
  return (
    <>
      <div className="card hero">
        <span className="muted">Indice Nonna: il cesto italiano di {idx.rows.length} ingredienti al prezzo più basso</span>
        <strong className="big">{formatNOK(idx.total)}</strong>
        {idx.change && idx.change.over > 0 && (
          <span className={idx.change.pct > 0 ? 'owed small' : 'saving small'}>
            {idx.change.pct > 0 ? '▲' : '▼'} {Math.abs(Math.round(idx.change.pct * 1000) / 10)}% in 30 giorni
            <span className="muted"> (su {idx.change.over} ingredienti con prezzo)</span>
          </span>
        )}
        <span className="small">Con i sostituti norvegesi: <strong className="saving">{formatNOK(idx.withSubs)}</strong></span>
        <span className="muted small">
          {idx.pricedCount} su {idx.rows.length} con un prezzo tuo, gli altri sono stime. Segui un ingrediente per avere il prezzo vero dal sync giornaliero.
        </span>
      </div>
      <ul className="list">
        {idx.rows.map((row) => <NonnaItem key={row.staple.id} row={row} k={k} reload={reload} />)}
      </ul>
    </>
  )
}

function PriceLine({ p, qty, k, reload }: { p: IngredientPrice; qty: number; k: Kitchen; reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const per = p.ingredient.unit === 'pz' ? 'pz' : p.ingredient.unit
  return (
    <span className="small">
      {p.estimated ? '≈ ' : ''}{formatNOK(p.perUnit)}/{per}
      {p.chainId ? <span className="muted"> da {chainName(k, p.chainId)}</span> : <span className="muted"> stima</span>}
      <span className="muted"> · {formatNOK(qty * p.perUnit)} nel cesto</span>
      {!p.itemId && (
        <button
          className="link-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await followIngredient(p.ingredient)
            reload()
          }}
        >
          Segui il prezzo
        </button>
      )}
    </span>
  )
}

function NonnaItem({ row, k, reload }: { row: NonnaRow; k: Kitchen; reload: () => void }) {
  const ing = row.price.ingredient
  return (
    <li className="card stack">
      <div className="page-head">
        <h2>{ing.name}</h2>
        <span className="muted small">in negozio: <em>{ing.nor.join(', ')}</em></span>
      </div>
      <PriceLine p={row.price} qty={row.staple.qty} k={k} reload={reload} />
      {row.subs.map((s) => (
        <div key={s.price.ingredient.id} className="sub stack">
          <span>
            ↳ <strong>{s.price.ingredient.name}</strong> <span className="muted small">({s.price.ingredient.nor.join(', ')})</span>
            {row.bestSub?.price === s.price && <span className="saving small"> risparmi {formatNOK(row.bestSub.saving)}</span>}
          </span>
          <span className="muted small">{s.note}</span>
          <PriceLine p={s.price} qty={row.staple.qty} k={k} reload={reload} />
        </div>
      ))}
    </li>
  )
}
