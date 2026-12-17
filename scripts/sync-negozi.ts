// Negozi vicino a casa con gli orari (Kassalapp /physical-stores) → Supabase (tabella stores).
// Serve alla "tassa della domenica": chi è aperto adesso e quando riapre il più conveniente.
// Gira una volta a settimana (.github/workflows/sync-negozi.yml): 1-3 chiamate a Kassalapp.
//
// Secret: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DISPENSA_USER_ID, KASSAL_API_KEY,
// DISPENSA_CASA_LAT, DISPENSA_CASA_LNG (posizione di casa) e, facoltativo, DISPENSA_RAGGIO_KM (default 3).
//
// Uso locale: node --experimental-strip-types scripts/sync-negozi.ts

import { KassalClient } from '../src/domain/prices/kassalapp.ts'
import type { Chain } from '../src/data/types.ts'

const env = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Variabile d'ambiente mancante: ${k}`)
  return v
}

async function main() {
  const lat = Number(process.env.DISPENSA_CASA_LAT)
  const lng = Number(process.env.DISPENSA_CASA_LNG)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) {
    console.log('DISPENSA_CASA_LAT / DISPENSA_CASA_LNG non impostati: salto il sync dei negozi.')
    return
  }
  const km = Number(process.env.DISPENSA_RAGGIO_KM) || 3
  const url = env('SUPABASE_URL').replace(/\/$/, '')
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const user = env('DISPENSA_USER_ID')
  const db = async <R>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<R> => {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.prefer ? { Prefer: init.prefer } : {}) },
    })
    if (!res.ok) throw new Error(`Supabase ${res.status} su ${path.split('?')[0]}: ${await res.text()}`)
    const text = await res.text()
    return (text ? JSON.parse(text) : null) as R
  }

  const kassal = new KassalClient({ apiKey: env('KASSAL_API_KEY'), maxCallsPerRun: 5 })
  const chains = await db<Pick<Chain, 'id' | 'kassal_code'>[]>('chains?select=id,kassal_code')
  const chainByCode = new Map(chains.flatMap((c) => (c.kassal_code ? [[c.kassal_code, c.id] as const] : [])))

  const found = await kassal.physicalStores(lat, lng, km)
  const rows = found.flatMap((s) => {
    const chainId = s.group ? chainByCode.get(s.group) : undefined
    if (!chainId) return []
    return [{ user_id: user, id: s.id, chain_id: chainId, name: s.name, address: s.address, lat: s.lat, lng: s.lng,
      opening_hours: s.openingHours, updated_at: new Date().toISOString() }]
  })
  if (rows.length) {
    await db('stores?on_conflict=user_id,id', { method: 'POST', prefer: 'return=minimal,resolution=merge-duplicates', body: JSON.stringify(rows) })
  }
  const skipped = [...new Set(found.filter((s) => !s.group || !chainByCode.has(s.group)).map((s) => s.group ?? '?'))]
  console.log(`Negozi entro ${km} km: ${found.length}, salvati ${rows.length}.${skipped.length ? ` Catene ignorate: ${skipped.join(', ')}.` : ''}`)
}

// I log di Actions in una repo pubblica li legge chiunque: niente id, coordinate o dati della dispensa.
main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e)
  console.error(msg
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/-?\d{1,3}\.\d{3,}/g, '<coord>')
    .slice(0, 300))
  process.exit(1)
})
