import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type HomeState, type LoyaltySetting, type UserSettings } from '../data'
import { supabase, isDemo } from '../lib/supabase'
import { useAsync } from '../ui/hooks'
import { BackupCard } from './BackupCard'

const PROGRAMS: { id: LoyaltySetting['program']; label: string; chains: string }[] = [
  { id: 'trumf', label: 'Trumf', chains: 'Kiwi, Meny, Spar, Joker' },
  { id: 'ae', label: 'Æ', chains: 'Rema 1000' },
  { id: 'coop', label: 'Coop', chains: 'Extra, Prix, Mega, Obs, Marked' },
]

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

export function Settings() {
  const { data, reload } = useAsync(async () => {
    const ds = await getData()
    const [settings, loyalty, home] = await Promise.all([ds.getSettings(), ds.listLoyalty(), ds.getHomeState()])
    return { settings, loyalty, home }
  }, [])
  const [saved, setSaved] = useState(false)

  async function save(patch: Partial<UserSettings>) {
    await (await getData()).saveSettings(patch)
    setSaved(true)
    reload()
  }
  async function saveHome(patch: Partial<HomeState>) {
    await (await getData()).saveHomeState(patch)
    setSaved(true)
    reload()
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
        <h2>Budget</h2>
        <label className="field">Per la spesa, da un Lånekassen all'altro (NOK)
          <input inputMode="decimal" defaultValue={s.monthly_budget ?? ''} onBlur={(e) => save({ monthly_budget: num(e.target.value) })} />
        </label>
        <label className="field">Alla settimana (NOK)
          <input inputMode="decimal" defaultValue={s.weekly_budget ?? ''} onBlur={(e) => save({ weekly_budget: num(e.target.value) })} />
        </label>
      </div>
      <div className="card stack" id="esami">
        <h2>Lånekassen e esami</h2>
        <label className="field">Il Lånekassen arriva il giorno (prima, se cade nel weekend o festivo)
          <input inputMode="numeric" defaultValue={data.home.payday_day}
            onBlur={(e) => { const n = Math.round(num(e.target.value) ?? 15); if (n >= 1 && n <= 31) saveHome({ payday_day: n }) }} />
        </label>
        <label className="field">Modalità esami fino al (Home ridotta all'osso: il numero del giorno e una spesa lampo)
          <input type="date" defaultValue={data.home.exam_until ?? ''} onChange={(e) => saveHome({ exam_until: e.target.value || null })} />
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
        <label className="field">Secondo negozio: vale la pena se risparmio almeno (NOK)
          <input inputMode="decimal" defaultValue={s.second_store_min_saving} onBlur={(e) => save({ second_store_min_saving: num(e.target.value) ?? 0 })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.pant_mode === 'subtract'} onChange={(e) => save({ pant_mode: e.target.checked ? 'subtract' : 'ignore' })} />
          Il pant non conta come spesa
        </label>
      </div>
      <BackupCard />
      <Link className="card row nav-card" to="/prezzi/impostazioni"><span className="nav-ico" aria-hidden="true">⏱️</span><span className="grow">Tempo, Trippel-Trumf e bonus per categoria</span><span aria-hidden="true">›</span></Link>
      <Link className="card row nav-card" to="/coinquilini"><span className="nav-ico" aria-hidden="true">👥</span><span className="grow">Coinquilini e chi deve cosa</span><span aria-hidden="true">›</span></Link>
      <Link className="card row nav-card" to="/cucina"><span className="nav-ico" aria-hidden="true">🍝</span><span className="grow">Cucina: menu della settimana e Indice Nonna</span><span aria-hidden="true">›</span></Link>
      {saved && <p className="muted small" role="status">Salvato.</p>}
      {!isDemo && <button className="btn" onClick={() => supabase!.auth.signOut()}>Esci</button>}
      <p className="muted small">Dispensa {__APP_VERSION__}</p>
    </section>
  )
}
