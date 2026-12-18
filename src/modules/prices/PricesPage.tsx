import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type Chain, type Item, type Unit } from '../../data'
import { INGREDIENTS } from '../../domain/cucina/catalog'
import { matchIngredients } from '../../domain/cucina/prices'
import { chainChip, formatNOK } from '../../domain/money'
import { buildPriceTable, cheapestByItem, type PriceTable } from '../../domain/prices/baseline'
import { activeBonuses, isoWeek, remindersFor } from '../../domain/prices/offers'
import { planShopping, type ListEntry, type PlanResult } from '../../domain/prices/shoppingPlan'
import { localISODate, nextTrippelDay, trippelAdvice, type TrippelDay } from '../../domain/prices/trippelTrumf'
import { useAsync } from '../../ui/hooks'
import { SearchPicker } from '../../ui/SearchPicker'
import { readList, writeList } from './shoppingList'
import { Alternatives } from './Alternatives'
import { ExportPricesButton } from './ExportPricesButton'
import { loadPrefs, REMINDERS, savePrefs, type PricePrefs } from './prefs'
import './prices.css'
import { Ink, ScaleArt } from '../../ui/ink'

const CHAINS_KEY = 'dispensa.catene-lista'
const ING = 'ing:'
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
const monthDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' })
const SOURCE_LABEL = { receipt: 'scontrino', api: 'Kassalapp', base: 'prezzo base' } as const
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
      <div className="ink-head">
        <div className="grow">
          <h1>Prezzi</h1>
          <p className="muted small">Dove costa meno, voce per voce.</p>
        </div>
        <ScaleArt />
        <Link className="btn ink-head-btn" to="/prezzi/impostazioni" aria-label="Impostazioni prezzi">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" />
          </svg>
        </Link>
      </div>
      <nav className="row small quick-links" aria-label="Controlli prezzi">
        <Link className="pill" to="/prezzi/vero-sconto">Vero sconto?</Link>
        <Link className="pill" to="/domenica">Tassa della domenica</Link>
        <Link className="pill" to="/scontrini/importa">Prezzi dai vecchi scontrini</Link>
        <ExportPricesButton className="pill" />
      </nav>
      {trippel && <TrippelBanner day={trippel} percent={data.prefs.trippel.percent} />}
      <Link className="card row nav-card" to="/cucina"><span className="nav-ico" aria-hidden="true"><Ink name="bowl" /></span><span className="grow">Cosa cucino con i prezzi di questa settimana?</span><span aria-hidden="true">›</span></Link>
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
        <p className="muted small">Prezzo vero al kg, al litro o al pezzo, già meno il bonus fedeltà. Lo scontrino vince sempre sul prezzo di Kassalapp; il prezzo base serve solo dove non hai ancora un prezzo.</p>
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
              <li key={item.id} className="row price-row">
                <span className="grow price-main">
                  <Link className="price-name" to={`/statistiche/voce/${item.id}`}>{item.name}</Link>
                  <span className="price-tags">
                    <span className="chip" style={chainChip(chain?.color)}>{chain?.name ?? best.chainId}</span>
                    {saving >= 5 && <span className="small price-save">−{saving}% sulla più cara</span>}
                  </span>
                </span>
                <span className="stack" style={{ gap: 0, textAlign: 'right' }}>
                  <strong>{formatNOK(best.realPerUnit)}/{UNIT_LABEL[item.unit]}</strong>
                  <span className="muted small">
                    {SOURCE_LABEL[best.source]} · {best.source === 'base' ? monthDate(best.observedAt) : shortDate(best.observedAt)}{best.stale ? ' · vecchio' : ''}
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
      <span aria-hidden="true" className="ink-dot ok" />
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
  const { chains, chainById, table, minSaving, prefs, trippel, trippelTable, today } = props
  // Voci create qui dalla ricerca: entrano subito nella lista senza ricaricare la pagina.
  const [extra, setExtra] = useState<Item[]>([])
  const items = useMemo(() => [...props.items, ...extra], [props.items, extra])
  const itemById = useMemo(() => new Map([...props.itemById, ...extra.map((i) => [i.id, i] as const)]), [props.itemById, extra])
  const [creating, setCreating] = useState<{ name: string; unit: Unit; nor: string } | null>(null)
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

  const pickOptions = useMemo(() => {
    const mine = items.map((i) => ({ id: i.id, label: i.name, hint: UNIT_LABEL[i.unit], keywords: i.search_terms }))
    // Ingredienti comuni che non hai ancora come voce (riso, latte…): sceglierli crea la voce.
    const have = new Set(matchIngredients(items).keys())
    const names = new Set(items.map((i) => i.name.toLowerCase()))
    const more = INGREDIENTS.filter((g) => !have.has(g.id) && !names.has(g.name.toLowerCase())).map((g) => ({
      id: `${ING}${g.id}`, label: g.name, hint: `${UNIT_LABEL[g.unit]} · nuova`, keywords: [...g.aliases, ...g.nor],
    }))
    return [...mine, ...more]
  }, [items])

  async function createItem(input: { name: string; category_id: string; unit: Unit; search_terms: string[] }) {
    const ds = await getData()
    const it = await ds.saveItem({ ...input, archived: false })
    setExtra((x) => [...x, it])
    setPick(it.id)
  }

  function onPick(id: string) {
    if (!id.startsWith(ING)) return setPick(id)
    const g = INGREDIENTS.find((x) => `${ING}${x.id}` === id)
    if (g) void createItem({ name: g.name, category_id: g.category, unit: g.unit, search_terms: g.nor })
  }

  function confirmCreate() {
    if (!creating?.name.trim()) return
    const name = creating.name.trim()
    void createItem({
      name: name[0].toUpperCase() + name.slice(1),
      category_id: 'altro',
      unit: creating.unit,
      search_terms: creating.nor.split(',').map((t) => t.trim()).filter(Boolean),
    })
    setCreating(null)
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
        <SearchPicker
          label="Voce"
          placeholder="Cerca una voce (es. an → ananas)…"
          options={pickOptions}
          value={pick}
          onChange={onPick}
          footer={(query, close) => (
            <li>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => {
                setCreating({ name: query.trim(), unit: 'kg', nor: '' })
                close()
              }}>
                + Nuova voce{query.trim() ? ` «${query.trim()}»` : '…'}
              </button>
            </li>
          )}
        />
        {creating && (
          <div className="stack new-voce" style={{ gap: 8 }}>
            <strong className="small">Nuova voce</strong>
            <input aria-label="Nome della nuova voce" placeholder="Nome (es. riso)" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
            <div className="row">
              <span className="small muted">Confronta i prezzi al</span>
              {(['kg', 'l', 'pz'] as const).map((u) => (
                <label key={u} className="check small">
                  <input type="radio" name="unit" checked={creating.unit === u} onChange={() => setCreating({ ...creating, unit: u })} /> {u}
                </label>
              ))}
            </div>
            <input aria-label="Nome in norvegese" placeholder="In negozio si chiama… (es. ris), facoltativo" value={creating.nor} onChange={(e) => setCreating({ ...creating, nor: e.target.value })} />
            <p className="muted small">Col nome norvegese l'aggiornamento prezzi la cerca anche online; altrimenti il prezzo arriva dal primo scontrino.</p>
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={!creating.name.trim()} onClick={confirmCreate}>Crea voce</button>
              <button type="button" className="btn" onClick={() => setCreating(null)}>Annulla</button>
            </div>
          </div>
        )}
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
