// Coda offline degli scontrini, in IndexedDB sul telefono.
// - 'photo': foto scattata e non ancora letta ("scatta ora, leggi dopo", o lettura non possibile offline).
// - 'reviewed': scontrino già corretto che non si è potuto salvare (niente rete): parte da solo appena torna la rete.
import type { DataSource } from '../../data/source'
import type { ReviewState } from './engine'
import { saveReview } from './save'

export type QueueEntry =
  | { id: string; created_at: string; kind: 'photo'; photo: Blob }
  | { id: string; created_at: string; kind: 'reviewed'; review: ReviewState; photo: Blob | null; ocrText: string | null; error?: string }

const DB = 'dispensa-coda'
const STORE = 'pending'
const listeners = new Set<() => void>()

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const req = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(req.result)
      t.onerror = () => reject(t.error)
    })
  } finally {
    db.close()
  }
}

const changed = () => listeners.forEach((l) => l())

/** Avvisa quando la coda cambia (per i contatori nell'interfaccia). */
export function onQueueChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function listQueue(): Promise<QueueEntry[]> {
  const all = await tx<QueueEntry[]>('readonly', (s) => s.getAll())
  return all.sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export const getQueued = (id: string) => tx<QueueEntry | undefined>('readonly', (s) => s.get(id))

async function put(e: QueueEntry) {
  await tx('readwrite', (s) => s.put(e))
  changed()
  return e
}

export const enqueuePhoto = (photo: Blob) =>
  put({ id: crypto.randomUUID(), created_at: new Date().toISOString(), kind: 'photo', photo })

export const enqueueReviewed = (review: ReviewState, photo: Blob | null, ocrText: string | null) =>
  put({ id: crypto.randomUUID(), created_at: new Date().toISOString(), kind: 'reviewed', review, photo, ocrText })

export async function removeQueued(id: string) {
  await tx('readwrite', (s) => s.delete(id))
  changed()
}

/** Errore da "niente rete" (vale la pena riprovare dopo) e non da dati sbagliati. */
export function isOfflineError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const msg = String((e as Error)?.message ?? e)
  return /failed to fetch|networkerror|network request failed|load failed/i.test(msg)
}

let flushing: Promise<number> | null = null

/** Salva gli scontrini corretti in attesa. Restituisce quanti sono partiti. */
export function flushQueue(ds: DataSource, save = saveReview): Promise<number> {
  flushing ??= (async () => {
    let sent = 0
    for (const e of await listQueue()) {
      if (e.kind !== 'reviewed') continue
      try {
        await save(ds, e.review, e.photo, e.ocrText)
        await removeQueued(e.id)
        sent++
      } catch (err) {
        if (isOfflineError(err)) break
        await put({ ...e, error: (err as Error).message })
      }
    }
    return sent
  })().finally(() => {
    flushing = null
  })
  return flushing
}

/** Svuota la coda all'avvio e ogni volta che torna la rete. */
export function startQueueSync(getDs: () => Promise<DataSource>) {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return
  const run = () => void getDs().then((ds) => flushQueue(ds)).catch(() => undefined)
  window.addEventListener('online', run)
  run()
}
