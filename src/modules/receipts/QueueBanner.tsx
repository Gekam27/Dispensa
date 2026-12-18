import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../../data'
import { flushQueue, listQueue, onQueueChange, removeQueued, type QueueEntry } from './queue'
import { Ink } from '../../ui/ink'

/** In cima alla lista scontrini: foto da leggere e scontrini in attesa di rete. */
export function QueueBanner({ onSent }: { onSent?: () => void }) {
  const [entries, setEntries] = useState<QueueEntry[]>([])
  useEffect(() => {
    if (!('indexedDB' in window)) return
    const load = () => void listQueue().then(setEntries).catch(() => setEntries([]))
    load()
    return onQueueChange(load)
  }, [])

  if (!entries.length) return null
  const photos = entries.filter((e) => e.kind === 'photo')
  const waiting = entries.filter((e) => e.kind === 'reviewed')

  async function retry() {
    if ((await flushQueue(await getData())) > 0) onSent?.()
  }

  return (
    <div className="card stack queue">
      {photos.length > 0 && (
        <>
          <strong>{photos.length === 1 ? '1 foto da leggere' : `${photos.length} foto da leggere`}</strong>
          <ul className="mini">
            {photos.map((p) => (
              <li key={p.id} className="row small">
                <span className="grow">Scattata {new Date(p.created_at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <Link className="btn" to={`/scontrini/nuovo?coda=${p.id}`}>Leggi</Link>
                <button className="btn" aria-label="Elimina foto" onClick={() => removeQueued(p.id)}><Ink name="close" size={18} /></button>
              </li>
            ))}
          </ul>
        </>
      )}
      {waiting.length > 0 && (
        <div className="row small">
          <span className="grow">
            {waiting.length === 1 ? '1 scontrino aspetta la rete' : `${waiting.length} scontrini aspettano la rete`}
            {waiting.some((w) => w.kind === 'reviewed' && w.error) && <span className="error"> · uno non è stato accettato</span>}
          </span>
          <button className="btn" onClick={retry}>Invia ora</button>
        </div>
      )}
    </div>
  )
}
