import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type LoyaltySetting, type UserSettings } from '../data'
import { setValute, simbolo, VALUTE, type LatoValuta, type Valuta } from '../domain/currency'
import { supabase, isDemo } from '../lib/supabase'
import { useAsync } from '../ui/hooks'
import { useValute } from '../ui/useValute'
import { BackupCard } from './BackupCard'
import { Ink } from '../ui/ink'

const PROGRAMS: { id: LoyaltySetting['program']; label: string; chains: string }[] = [
  { id: 'trumf', label: 'Trumf', chains: 'Kiwi, Meny, Spar, Joker' },
  { id: 'ae', label: 'Æ', chains: 'Rema 1000' },
  { id: 'coop', label: 'Coop', chains: 'Extra, Prix, Mega, Obs, Marked' },
]

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

export function Settings() {
  const { data, reload } = useAsync(async () => {
    const ds = await getData()
    const [settings, loyalty] = await Promise.all([ds.getSettings(), ds.listLoyalty()])
    return { settings, loyalty }
  }, [])
  const [saved, setSaved] = useState(false)
  const valute = useValute()

  async function save(patch: Partial<UserSettings>) {
    await (await getData()).saveSettings(patch)
    setSaved(true)
    reload()
  }
  async function saveValuta(lato: LatoValuta, v: Valuta) {
    const next = { ...valute, [lato]: v }
    setValute(next)
    try { await (await getData()).saveHomeState({ valute: next }) } catch { /* resta su questo dispositivo */ }
  }
  async function saveLoyalty(program: LoyaltySetting['program'], v: string) {
    await (await getData()).saveLoyalty(program, num(v) ?? 0)
    setSaved(true)
    reload()
  }

  if (!data) return <section className="page"><h1>Impostazioni</h1></section>
  const s = data.settings
  const pct = (p: string) => data.loyalty.find((l) => l.program === p)?.percent ?? 0
  return (
    <section className="page stack">
      <h1>Impostazioni</h1>
      <div className="card stack">
        <h2>Budget della spesa</h2>
        <p className="muted small">Solo il supermercato, mese di calendario: decide il numero «al giorno» della Home. Il budget di tutte le spese (affitto, uscite, trasporti…) è in <Link to="/soldi/budget">Soldi › Budget</Link>.</p>
        <label className="field">Spesa al mese ({simbolo('spesa')})
          <input inputMode="decimal" defaultValue={s.monthly_budget ?? ''} onBlur={(e) => save({ monthly_budget: num(e.target.value) })} />
        </label>
        <label className="field">Alla settimana ({simbolo('spesa')}, facoltativo)
          <input inputMode="decimal" defaultValue={s.weekly_budget ?? ''} onBlur={(e) => save({ weekly_budget: num(e.target.value) })} />
        </label>
      </div>
      <div className="card stack" id="valuta">
        <h2>Valuta</h2>
        <p className="muted small">Cambia solo il simbolo accanto agli importi: i numeri già salvati non vengono convertiti. I prezzi di listino dei negozi norvegesi restano in corone.</p>
        <label className="field">Spesa e scontrini
          <select value={valute.spesa} onChange={(e) => saveValuta('spesa', e.target.value as Valuta)}>
            {VALUTE.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </label>
        <label className="field">Soldi
          <select value={valute.soldi} onChange={(e) => saveValuta('soldi', e.target.value as Valuta)}>
            {VALUTE.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </label>
      </div>
      <div className="card stack">
        <h2>Bonus fedeltà</h2>
        <p className="muted small">La percentuale che ti torna indietro: il prezzo reale è il prezzo meno il bonus.</p>
        {PROGRAMS.map((p) => (
          <label key={p.id} className="field">{p.label} <span className="muted small">({p.chains})</span>
            <input inputMode="decimal" defaultValue={pct(p.id)} onBlur={(e) => saveLoyalty(p.id, e.target.value)} />
          </label>
        ))}
      </div>
      <div className="card stack">
        <h2>Spesa</h2>
        <label className="field">Secondo negozio: vale la pena se risparmio almeno ({simbolo('spesa')})
          <input inputMode="decimal" defaultValue={s.second_store_min_saving} onBlur={(e) => save({ second_store_min_saving: num(e.target.value) ?? 0 })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.pant_mode === 'subtract'} onChange={(e) => save({ pant_mode: e.target.checked ? 'subtract' : 'ignore' })} />
          Il pant non conta come spesa
        </label>
      </div>
      <Link className="card row nav-card" to="/scontrini"><span className="nav-ico" aria-hidden="true"><Ink name="receipts" /></span><span className="grow">Cronologia scontrini<span className="muted small nav-sub">e importa i vecchi scontrini</span></span><span aria-hidden="true">›</span></Link>
      <Link className="card row nav-card" to="/soldi/collega"><span className="nav-ico" aria-hidden="true"><Ink name="card" /></span><span className="grow">Pagamenti automatici<span className="muted small nav-sub">le spese Apple Pay arrivano da sole in Soldi</span></span><span aria-hidden="true">›</span></Link>
      <BackupCard />
      <Link className="card row nav-card" to="/prezzi/impostazioni"><span className="nav-ico" aria-hidden="true">⏱️</span><span className="grow">Tempo, Trippel-Trumf e bonus per categoria</span><span aria-hidden="true">›</span></Link>
      <Link className="card row nav-card" to="/coinquilini"><span className="nav-ico" aria-hidden="true"><Ink name="people" /></span><span className="grow">Coinquilini e chi deve cosa</span><span aria-hidden="true">›</span></Link>
      <Link className="card row nav-card" to="/cucina"><span className="nav-ico" aria-hidden="true"><Ink name="bowl" /></span><span className="grow">Cucina: menu della settimana e Indice Nonna</span><span aria-hidden="true">›</span></Link>
      {saved && <p className="muted small" role="status">Salvato.</p>}
      {!isDemo && <button className="btn" onClick={() => supabase!.auth.signOut()}>Esci</button>}
      <p className="muted small">Dispensa {__APP_VERSION__}</p>
    </section>
  )
}
