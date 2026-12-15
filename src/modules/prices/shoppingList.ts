// La lista della spesa vive nel telefono (localStorage): la usano Prezzi e il "ti serve" in Home.
import type { ListEntry } from '../../domain/prices/shoppingPlan'

export const LIST_KEY = 'dispensa.lista'

export function readList(): ListEntry[] {
  try {
    const v = localStorage.getItem(LIST_KEY)
    return v ? (JSON.parse(v) as ListEntry[]) : []
  } catch {
    return []
  }
}

export function writeList(list: ListEntry[]) {
  localStorage.setItem(LIST_KEY, JSON.stringify(list))
}

/** Aggiunge voci alla lista; se una c'è già, tiene la quantità che c'era. Restituisce quante sono nuove. */
export function addToList(entries: ListEntry[]): number {
  const list = readList()
  const have = new Set(list.map((e) => e.itemId))
  const fresh = entries.filter((e) => !have.has(e.itemId) && e.qty > 0)
  writeList([...list, ...fresh])
  return fresh.length
}
