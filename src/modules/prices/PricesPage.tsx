import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type Chain, type Item } from '../../data'
import { chainChip, formatNOK } from '../../domain/money'
import { buildPriceTable, cheapestByItem, type PriceTable } from '../../domain/prices/baseline'
import { activeBonuses, isoWeek, remindersFor } from '../../domain/prices/offers'
import { planShopping, type ListEntry, type PlanResult } from '../../domain/prices/shoppingPlan'
import { localISODate, nextTrippelDay, trippelAdvice, type TrippelDay } from '../../domain/prices/trippelTrumf'
import { useAsync } from '../../ui/hooks'
import { readList, writeList } from './shoppingList'
import { Alternatives } from './Alternatives'
import { loadPrefs, REMINDERS, savePrefs, type PricePrefs } from './prefs'
import './prices.css'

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
const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
const TRUMF_CHAINS = new Set(['kiwi', 'meny', 'spar', 'joker'])

export function PricesPage() {
  const { data, error } = useAsync(async () => {
    const ds = await getData()
    const [items, chains, current, loyalty, settings] = await Promise.all([
      ds.listItems(), ds.listChains(), ds.listCurrentPrices(), ds.listLoyalty(), ds.getSettings(),
    ])
    const prefs = loadPrefs()
    const live = items.filter((i) => !i.archived)
    const opts = { categoryOf: new Map(live.map((i) => [i.id, i.category_id])), categoryBonuses: activeBonuses(prefs.categoryBonuses) }
    return {
      items: live,
      chains,
      settings,
      prefs,
      table: buildPriceTable(current, chains, loyalty, opts),
      // Stessi prezzi col bonus Trumf dei giorni Trippel: per dire quanto si risparmia aspettando.
      trippelTable: buildPriceTable(current, chains, loyalty, { ...opts, loyaltyOverride: { trumf: prefs.trippel.percent } }),
    }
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
  data: { items: Item[]; chains: Chain[]; table: PriceTable; trippelTable: PriceTable; prefs: PricePrefs; settings: { second_store_min_saving: number } }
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
  const today = localISODate()
  const trippel = nextTrippelDay(today, { ...data.prefs.trippel })

  return (
    <section className="page stack">
      <div className="row">
        <h1 className="grow">Prezzi</h1>
        <Link className="btn" to="/prezzi/impostazioni" aria-label="Impostazioni prezzi">⚙️</Link>
      </div>
      <nav className="row wrap small" aria-label="Controlli prezzi">
        <Link className="pill" to="/prezzi/vero-sconto">🔍 Vero sconto?</Link>
        <Link className="pill" to="/domenica">🕰️ Tassa della domenica</Link>
        <Link className="pill" to="/scontrini/importa">🧾 Prezzi dai vecchi scontrini</Link>
      </nav>
      {trippel && <TrippelBanner day={trippel} percent={data.prefs.trippel.percent} />}
      <Link className="card row" to="/cucina"><span className="grow">🍝 Cosa cucino con i prezzi di questa settimana?</span><span aria-hidden="true">›</span></Link>
      <ShoppingList
        prefs={data.prefs}
        trippel={trippel}
        trippelTable={data.trippelTable}
        today={today}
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

function TrippelBanner({ day, percent }: { day: TrippelDay; percent: number }) {
  const when = day.daysAway === 0 ? 'Oggi' : day.daysAway === 1 ? 'Domani' : `Fra ${day.daysAway} giorni`
  return (
    <div className={`card row trippel${day.daysAway === 0 ? ' today' : ''}`} role="status">
      <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🟢</span>
      <span className="grow stack" style={{ gap: 0 }}>
        <strong>{when}: Trippel-Trumf al {percent}%</strong>
        <span className="muted small">
          {longDate(day.date)} · Kiwi, Meny, Spar, Joker · {day.confirmed ? 'confermato' : 'previsto, Trumf lo annuncia la settimana stessa'}
        </span>
      </span>
    </div>
  )
}

function ShoppingList(props: {
  items: Item[]
  chains: Chain[]
  chainById: Map<string, Chain>
  itemById: Map<string, Item>
  table: PriceTable
  minSaving: number
  prefs: PricePrefs
  trippel: TrippelDay | null
  trippelTable: PriceTable
  today: string
}) {
  const { items, chains, chainById, itemById, table, minSaving, prefs, trippel, trippelTable, today } = props
  const [done, setDone] = useState(prefs.remindersDone)
  const [list, setList] = useState<ListEntry[]>(readList)
  const [chosen, setChosen] = useState<string[]>(() => stored(CHAINS_KEY, chains.map((c) => c.id)))
  const [pick, setPick] = useState('')
  const [qty, setQty] = useState('1')

  const update = (next: ListEntry[]) => {
    setList(next)
    writeList(next)
  }
  const toggleChain = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]
    setChosen(next)
    localStorage.setItem(CHAINS_KEY, JSON.stringify(next))
  }

  const usable = useMemo(() => chosen.filter((id) => chainById.has(id)), [chosen, chainById])
  const planOpts = useMemo(
    () => ({ minSavingPerExtraStore: minSaving, chainIds: usable, hourlyValue: prefs.hourlyValue, travelMinutes: prefs.travelMinutes }),
    [minSaving, usable, prefs],
  )
  const plan = useMemo(() => (list.length && usable.length ? planShopping(list, table, planOpts) : null), [list, usable, table, planOpts])
  const onTrippel = useMemo(
    () => (plan && trippel && trippel.daysAway > 0 ? planShopping(list, trippelTable, planOpts) : null),
    [plan, trippel, list, trippelTable, planOpts],
  )
  const planChains = plan?.recommended.stores.map((s) => s.chainId) ?? []
  const reminders = prefs.remindersOn ? remindersFor(planChains, REMINDERS, done, today) : []

  function markDone(id: string, on: boolean) {
    const p = loadPrefs()
    const next = { ...p.remindersDone }
    if (on) next[id] = isoWeek(today)
    else delete next[id]
    savePrefs({ ...p, remindersDone: next })
    setDone(next)
  }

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
          {plan.recommended.travelCost > 0 && (
            <p className="muted small">
              Più {plan.recommended.travelMinutes} minuti di tragitto, che col tuo tempo valgono {formatNOK(plan.recommended.travelCost)}.
            </p>
          )}
          {trippel && onTrippel && (
            <TrippelHint chainById={chainById} day={trippel} today={plan} trippel={onTrippel} trumfUsed={planChains.some((c) => TRUMF_CHAINS.has(c))} />
          )}
          {trippel?.daysAway === 0 && planChains.some((c) => TRUMF_CHAINS.has(c)) && (
            <p className="small saving">Oggi è Trippel-Trumf: i prezzi Kiwi, Meny, Spar e Joker qui sopra sono già col bonus normale, alla cassa avrai di più.</p>
          )}
          {reminders.length > 0 && (
            <div className="stack reminders" style={{ gap: 4 }}>
              <strong className="small">Prima di uscire</strong>
              {reminders.map((r) => (
                <label key={r.id} className="check small">
                  <input type="checkbox" checked={r.done} onChange={(e) => markDone(r.id, e.target.checked)} /> {r.text}
                </label>
              ))}
            </div>
          )}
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

function TrippelHint({ chainById, day, today, trippel, trumfUsed }: {
  chainById: Map<string, Chain>
  day: TrippelDay
  today: PlanResult
  trippel: PlanResult
  trumfUsed: boolean
}) {
  const { saving, wait } = trippelAdvice(today.recommended.effectiveTotal, trippel.recommended.effectiveTotal, day)
  if (saving <= 0) return null
  const where = trippel.recommended.stores.map((s) => chainById.get(s.chainId)?.name ?? s.chainId).join(' + ')
  return (
    <p className={`small${wait ? ' saving' : ' muted'}`}>
      {wait
        ? `Se aspetti ${longDate(day.date)} risparmi ${formatNOK(saving)} in più con Trippel-Trumf.`
        : `Al prossimo Trippel-Trumf (${shortDate(day.date)}) questa lista costerebbe ${formatNOK(saving)} in meno: troppo lontano per aspettare.`}
      {!trumfUsed && wait ? ` Conviene farla in ${where}.` : ''}
    </p>
  )
}
