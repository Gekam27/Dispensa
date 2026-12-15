import { useRef, useState } from 'react'
import { getData } from '../data'
import { backupRows, linesCsv, makeBackup, parseBackup, type Backup } from '../domain/backup'
import { invalidateDashboard } from '../modules/dashboard/useDashboard'

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const today = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-GG, ora locale

/** Impostazioni › Backup: scarica tutto (JSON), le righe in CSV, ripristina da file. */
export function BackupCard() {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Backup | null>(null)
  const file = useRef<HTMLInputElement>(null)

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setMsg(null)
    try {
      setMsg(await fn())
    } catch (e) {
      setMsg(`Errore: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const exportJson = () => run(async () => {
    const b = makeBackup(await (await getData()).exportAll())
    download(`dispensa-backup-${today()}.json`, JSON.stringify(b), 'application/json')
    localStorage.setItem('dispensa.ultimo-backup', b.exported_at)
    return `Backup scaricato: ${backupRows(b)} righe.`
  })

  const exportCsv = () => run(async () => {
    const ds = await getData()
    const [tables, chains, items] = await Promise.all([ds.exportAll(), ds.listChains(), ds.listItems()])
    const chain = new Map(chains.map((c) => [c.id, c.name]))
    const item = new Map(items.map((i) => [i.id, i.name]))
    download(`dispensa-righe-${today()}.csv`, '﻿' + linesCsv(tables, {
      chain: (id) => chain.get(id) ?? id, item: (id) => (id ? item.get(id) ?? '' : ''),
    }), 'text/csv;charset=utf-8')
    return 'CSV scaricato (si apre con Excel o Numbers).'
  })

  async function pick(f: File | undefined) {
    if (!f) return
    setMsg(null)
    try {
      setPending(parseBackup(await f.text()))
    } catch (e) {
      setMsg(`Errore: ${(e as Error).message}`)
    }
    if (file.current) file.current.value = ''
  }

  const restore = () => run(async () => {
    const n = await (await getData()).importAll(pending!.tables)
    setPending(null)
    invalidateDashboard()
    return `Ripristinate ${n} righe.`
  })

  const last = localStorage.getItem('dispensa.ultimo-backup')
  return (
    <div className="card stack">
      <h2>Backup</h2>
      <p className="muted small">
        Una copia di tutti i tuoi dati sul telefono. Il piano gratuito di Supabase si mette in pausa se non lo usi: con il backup non perdi niente.
        {last ? ` Ultimo backup: ${new Date(last).toLocaleDateString('it-IT')}.` : ' Non hai ancora fatto un backup.'}
      </p>
      <button className="btn" onClick={exportJson} disabled={busy}>⬇️ Scarica backup completo (JSON)</button>
      <button className="btn" onClick={exportCsv} disabled={busy}>📄 Scarica gli articoli in CSV</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {pending ? (
        <div className="stack" style={{ gap: 8 }}>
          <p className="small">
            Backup del {new Date(pending.exported_at).toLocaleDateString('it-IT')} con {backupRows(pending)} righe.
            Aggiunge o aggiorna, non cancella niente. Procedo?
          </p>
          <div className="row">
            <button className="btn grow" onClick={() => setPending(null)} disabled={busy}>Annulla</button>
            <button className="btn btn-primary grow" onClick={restore} disabled={busy}>Ripristina</button>
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => file.current?.click()} disabled={busy}>↩️ Ripristina da un backup</button>
      )}
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  )
}
