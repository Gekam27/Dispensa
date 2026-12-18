// @vitest-environment node
// Migrazione 0010 (budget): categorie tue, spese fisse, entrate; permessi e RLS come le altre tabelle.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { BACKUP_TABLES } from '../../src/domain/backup'

const dir = join(import.meta.dirname, '..', 'migrations')
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'

let db: PGlite

async function as<T>(user: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`)
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec('create extension if not exists pgcrypto;')
  await db.exec(readFileSync(join(import.meta.dirname, 'supabaseStub.sql'), 'utf8'))
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  // Rieseguibile, anche con 0008 e 0009 rilanciate dopo.
  await db.exec(readFileSync(join(dir, '0010_budget.sql'), 'utf8'))
  await db.exec(readFileSync(join(dir, '0009_soldi.sql'), 'utf8'))
  await db.exec(readFileSync(join(dir, '0008_sicurezza.sql'), 'utf8'))
  // Due utenti: nessun proprietario scelto, quindi il blocco "solo proprietario" lascia passare entrambi (come nei test di 0009).
  await db.exec(`insert into auth.users values ('${A}'), ('${B}');`)
}, 60_000)

describe('0010: budget', () => {
  it('le tabelle nuove sono nel backup', () => {
    expect(BACKUP_TABLES).toContain('money_categories')
    expect(BACKUP_TABLES).toContain('recurring_payments')
  })

  it('categorie: le mie, con budget; B non le vede', async () => {
    await as(A, () => db.query(`insert into money_categories (id, label, icon, budget, custom) values ('u-gatto', 'Gatto', '🐾', 300, true), ('fuori', 'Bar', '☕', 600, false)`))
    const mine = await as(A, async () => (await db.query<{ id: string }>('select id from money_categories order by id')).rows.map((r) => r.id))
    expect(mine).toEqual(['fuori', 'u-gatto'])
    expect(await as(B, async () => (await db.query('select * from money_categories')).rows)).toHaveLength(0)
    // stesso id per un altro utente: va bene (chiave = utente + id)
    await as(B, () => db.query(`insert into money_categories (id, label) values ('fuori', 'Fuori')`))
    await expect(as(A, () => db.query(`insert into money_categories (id, label) values ('Non Valido!', 'x')`))).rejects.toThrow(/check/)
    await expect(as(A, () => db.query(`insert into money_categories (id, label, budget) values ('neg', 'x', -1)`))).rejects.toThrow(/check/)
  })

  it('pagamenti: entrate, spese fisse e categorie create da me', async () => {
    await as(A, () => db.query(`insert into payments (amount_nok, merchant, kind, category) values (3200, 'Stipendio', 'income', 'lavoro')`))
    await as(A, () => db.query(`insert into payments (amount_nok, merchant, category, source, dedupe_key) values (300, 'Veterinario', 'u-gatto', 'recurring', 'fissa:x:2026-12')`))
    // stessa chiave = già creata: ON CONFLICT DO NOTHING (come fa l'app)
    await as(A, () => db.query(`insert into payments (amount_nok, merchant, source, dedupe_key) values (300, 'Veterinario', 'recurring', 'fissa:x:2026-12') on conflict (dedupe_key) do nothing`))
    const rows = await as(A, async () => (await db.query<{ kind: string; source: string }>('select kind, source from payments order by created_at')).rows)
    expect(rows).toEqual([{ kind: 'income', source: 'manual' }, { kind: 'expense', source: 'recurring' }])
    await expect(as(A, () => db.query(`insert into payments (amount_nok, merchant, kind) values (1, 'x', 'regalo')`))).rejects.toThrow(/check/)
    await expect(as(A, () => db.query(`insert into payments (amount_nok, merchant, source) values (1, 'x', 'hack')`))).rejects.toThrow(/check/)
    await as(A, () => db.query(`insert into merchant_rules (merchant_key, category) values ('vet', 'u-gatto')`))
  })

  it('spese fisse: mie, valori controllati', async () => {
    await as(A, () => db.query(`insert into recurring_payments (label, amount_nok, category, day_of_month) values ('Affitto', 4950, 'casa', 1)`))
    const r = await as(A, async () => (await db.query<{ kind: string; starts_on: string; active: boolean }>('select kind, starts_on::text, active from recurring_payments')).rows[0])
    expect(r.kind).toBe('expense')
    expect(r.starts_on).toMatch(/^\d{4}-\d{2}-01$/)
    expect(r.active).toBe(true)
    expect(await as(B, async () => (await db.query('select * from recurring_payments')).rows)).toHaveLength(0)
    await expect(as(A, () => db.query(`insert into recurring_payments (label, amount_nok, day_of_month) values ('x', 10, 32)`))).rejects.toThrow(/check/)
    await expect(as(A, () => db.query(`insert into recurring_payments (label, amount_nok, day_of_month) values ('x', 0, 5)`))).rejects.toThrow(/check/)
  })

  it('anon non legge né scrive le tabelle nuove', async () => {
    const r = await db.query<Record<string, boolean>>(`select
      has_table_privilege('anon', 'public.money_categories', 'select') as a,
      has_table_privilege('anon', 'public.recurring_payments', 'select') as b,
      has_table_privilege('anon', 'public.recurring_payments', 'insert') as c,
      has_table_privilege('authenticated', 'public.recurring_payments', 'insert') as d`)
    expect(r.rows[0]).toEqual({ a: false, b: false, c: false, d: true })
  })

  it('il Comando Rapido continua a imbucare spese (kind di default)', async () => {
    const t = await as(B, async () => (await db.query<{ t: string }>(`select public.create_payment_token('iPhone') as t`)).rows[0].t)
    await db.exec('set role anon')
    try {
      await db.query(`select public.ingest_payment(chiave => $1, importo => '42,00 kr', esercente => 'AtB', carta => null, quando => null)`, [t])
    } finally {
      await db.exec('reset role')
    }
    const p = await as(B, async () => (await db.query<{ kind: string; source: string }>(`select kind, source from payments where merchant = 'AtB'`)).rows[0])
    expect(p).toEqual({ kind: 'expense', source: 'auto' })
  })
})
