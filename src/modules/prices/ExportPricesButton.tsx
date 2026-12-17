import { useState } from 'react'
import { getData } from '../../data'

/**
 * Scarica "prezzi-AAAA-MM-GG.md": l'ultimo prezzo tuo per ogni voce e catena. Si ricarica da
 * Scontrini › Importa › "Prezzi dai tuoi vecchi scontrini" (doppioni saltati).
 */
export function ExportPricesButton({ className = 'btn' }: { className?: string }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    setMsg(null)
    try {
      const [{ buildPriceExport }, ds] = await Promise.all([import('../../domain/prices/priceExport'), getData()])
      const [items, chains, current] = await Promise.all([ds.listItems(), ds.listChains(), ds.listCurrentPrices()])
      const today = new Date().toLocaleDateString('sv-SE') // AAAA-MM-GG, ora locale
      const { markdown, rows } = buildPriceExport(items, chains, current, today)
      if (!rows) { setMsg('Ancora nessun prezzo tuo da esportare.'); return }
      const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: `prezzi-${today}.md` })
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMsg(`Scaricato: ${rows} prezzi (voce + catena).`)
    } catch (e) {
      setMsg(`Errore: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={run}>
        {busy ? 'Preparo…' : '⬇️ Esporta prezzi'}
      </button>
      {msg && <span role="status" className="small muted">{msg}</span>}
    </>
  )
}
