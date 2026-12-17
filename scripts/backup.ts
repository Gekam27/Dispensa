// Backup settimanale da GitHub Actions: scarica tutte le tabelle dell'utente in un JSON
// (stesso formato del pulsante in Impostazioni, ripristinabile dall'app) e lo salva come
// artifact del workflow, ma solo cifrato con age (la repo è pubblica: vedi backup.yml). Toccare il database ogni settimana
// evita anche che il piano gratuito di Supabase metta in pausa il progetto.
import { mkdirSync, writeFileSync } from 'node:fs'
import { BACKUP_TABLES, backupRows, makeBackup, type BackupTables } from '../src/domain/backup.ts'

const env = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Variabile d'ambiente mancante: ${k}`)
  return v
}
const SUPABASE_URL = env('SUPABASE_URL').replace(/\/$/, '')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const USER_ID = env('DISPENSA_USER_ID')

async function page(table: string, offset: number): Promise<Record<string, unknown>[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&user_id=eq.${USER_ID}&limit=1000&offset=${offset}`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  })
  if (!res.ok) throw new Error(`Supabase ${res.status} su ${table}: ${await res.text()}`)
  return (await res.json()) as Record<string, unknown>[]
}

const tables: BackupTables = {}
for (const t of BACKUP_TABLES) {
  const rows: Record<string, unknown>[] = []
  for (let off = 0; ; off += 1000) {
    const p = await page(t, off)
    rows.push(...p)
    if (p.length < 1000) break
  }
  tables[t] = rows
}
const b = makeBackup(tables)
mkdirSync('backup', { recursive: true })
const name = `backup/dispensa-backup-${b.exported_at.slice(0, 10)}.json`
writeFileSync(name, JSON.stringify(b))
console.log(`${name}: ${backupRows(b)} righe`)
