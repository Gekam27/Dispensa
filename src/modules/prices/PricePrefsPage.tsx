import { simbolo } from '../../domain/currency'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { formatNOK } from '../../domain/money'
import { EXPECTED_TRIPPEL_DATES, isThursday, localISODate } from '../../domain/prices/trippelTrumf'
import { useAsync } from '../../ui/hooks'
import { loadPrefs, savePrefs, type PricePrefs } from './prefs'
import './prices.css'

const num = (v: string) => {
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}
const dateLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/** Impostazioni del modulo prezzi: tempo, tragitti, Trippel-Trumf, bonus di categoria, promemoria. */
export function PricePrefsPage() {
  const { data } = useAsync(async () => (await getData()).listChains(), [])
  const [prefs, setPrefs] = useState<PricePrefs>(loadPrefs)
  const [newDate, setNewDate] = useState('')
  const today = localISODate()

  const update = (patch: Partial<PricePrefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    savePrefs(next)
  }
  const trippel = (patch: Partial<PricePrefs['trippel']>) => update({ trippel: { ...prefs.trippel, ...patch } })

  const chains = (data ?? []).filter((c) => c.kassal_code)
  const chainName = (id: string) => data?.find((c) => c.id === id)?.name ?? id
  const upcoming = [...new Set([...prefs.trippel.confirmed, ...(prefs.trippel.useExpected ? EXPECTED_TRIPPEL_DATES : [])])]
    .filter((d) => d >= today && !prefs.trippel.dismissed.includes(d))
    .sort()
  const exampleCost = prefs.hourlyValue ? (prefs.hourlyValue * 20) / 60 : 0

  return (
    <section className="page stack">
      <div className="row">
        <Link to="/prezzi" className="btn" aria-label="Indietro">‹</Link>
        <h1 className="grow">Impostazioni prezzi</h1>
      </div>
      <p className="muted small">Salvate su questo telefono.</p>

      <div className="card stack">
        <h2>Il tuo tempo vale</h2>
        <p className="muted small">
          Un secondo negozio conviene solo se il risparmio paga anche il tragitto. Lascia 0 per non contare il tempo.
        </p>
        <label className="field">Un'ora del tuo tempo vale ({simbolo('spesa')})
          <input inputMode="decimal" defaultValue={prefs.hourlyValue || ''} placeholder="es. 150" onBlur={(e) => update({ hourlyValue: num(e.target.value) })} />
        </label>
        {exampleCost > 0 && <p className="muted small">20 minuti in più ti costano {formatNOK(exampleCost)}.</p>}
        <strong className="small">Minuti per andare e tornare</strong>
        {chains.map((c) => (
          <label key={c.id} className="row small">
            <span className="grow">{c.name}</span>
            <input
              style={{ width: 72 }}
              inputMode="numeric"
              aria-label={`Minuti ${c.name}`}
              defaultValue={prefs.travelMinutes[c.id] || ''}
              placeholder="min"
              onBlur={(e) => update({ travelMinutes: { ...prefs.travelMinutes, [c.id]: num(e.target.value) } })}
            />
          </label>
        ))}
      </div>

      <div className="card stack">
        <h2>Giovedì Trippel-Trumf</h2>
        <p className="muted small">
          Alcuni giovedì il bonus Trumf sale dall'1% al 3% da Kiwi, Meny, Spar e Joker. Trumf annuncia la data solo la
          settimana stessa: quando arriva l'avviso nell'app, aggiungila qui come confermata.
        </p>
        <label className="field">Il tuo bonus nei giorni Trippel (%)
          <select value={prefs.trippel.percent} onChange={(e) => trippel({ percent: Number(e.target.value) })}>
            <option value={3}>3% (Trumf normale)</option>
            <option value={4}>4% (con Trumf Kredittkort)</option>
            <option value={5}>5% (Kredittkort + Trumf Pay)</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.trippel.useExpected} onChange={(e) => trippel({ useExpected: e.target.checked })} />
          Usa anche le date previste
        </label>
        <div className="row">
          <input type="date" className="grow" aria-label="Data confermata" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <button
            className="btn"
            disabled={!newDate}
            onClick={() => {
              trippel({ confirmed: [...new Set([...prefs.trippel.confirmed, newDate])].sort(), dismissed: prefs.trippel.dismissed.filter((d) => d !== newDate) })
              setNewDate('')
            }}
          >
            Confermata
          </button>
        </div>
        {newDate && !isThursday(newDate) && <p className="small" style={{ color: 'var(--color-warn)' }}>Di solito è un giovedì: controlla la data.</p>}
        <ul className="list" style={{ gap: 2 }}>
          {upcoming.map((d) => {
            const confirmed = prefs.trippel.confirmed.includes(d)
            return (
              <li key={d} className="row small">
                <span className="grow">{dateLabel(d)}</span>
                <span className="tag">{confirmed ? 'confermata' : 'prevista'}</span>
                <button
                  className="btn"
                  style={{ padding: '0 8px' }}
                  aria-label={`Togli ${d}`}
                  onClick={() => trippel({ confirmed: prefs.trippel.confirmed.filter((x) => x !== d), dismissed: confirmed ? prefs.trippel.dismissed : [...prefs.trippel.dismissed, d] })}
                >
                  ×
                </button>
              </li>
            )
          })}
          {upcoming.length === 0 && <li className="muted small">Nessuna data in arrivo.</li>}
        </ul>
      </div>

      <div className="card stack">
        <h2>Bonus per categoria</h2>
        <p className="muted small">
          Sconti in più su una categoria, oltre al bonus fedeltà. Accendi solo quelli che hai attivato davvero e correggi la
          percentuale se è cambiata.
        </p>
        {prefs.categoryBonuses.map((b) => (
          <div key={b.id} className="row small">
            <label className="check grow">
              <input
                type="checkbox"
                checked={b.enabled}
                onChange={(e) => update({ categoryBonuses: prefs.categoryBonuses.map((x) => (x.id === b.id ? { ...x, enabled: e.target.checked } : x)) })}
              />{' '}
              {b.label} <span className="muted">({chainName(b.chainId)})</span>
            </label>
            <input
              style={{ width: 56 }}
              inputMode="decimal"
              aria-label={`Percentuale ${b.label}`}
              defaultValue={b.percent}
              onBlur={(e) => update({ categoryBonuses: prefs.categoryBonuses.map((x) => (x.id === b.id ? { ...x, percent: num(e.target.value) } : x)) })}
            />
            <span>%</span>
          </div>
        ))}
      </div>

      <div className="card stack">
        <h2>Promemoria offerte</h2>
        <label className="check">
          <input type="checkbox" checked={prefs.remindersOn} onChange={(e) => update({ remindersOn: e.target.checked })} />
          Nella lista, ricordami le offerte da attivare nelle app (Æ, Coop, Kiwi Pluss, Meny Mer, Joker) prima di uscire
        </label>
      </div>
    </section>
  )
}
