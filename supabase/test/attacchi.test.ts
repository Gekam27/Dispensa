// @vitest-environment node
// Stress test di sicurezza: un database con tutte le migrazioni, il proprietario (A) con i suoi dati,
// e un intruso (B) che si è registrato con la chiave pubblica e prova di tutto. Più l'utente anonimo.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const dir = join(import.meta.dirname, '..', 'migrations')
const A = '00000000-0000-0000-0000-00000000000a' // proprietario
const B = '00000000-0000-0000-0000-00000000000b' // intruso

let db: PGlite
const ids: Record<string, string> = {}

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(user
    ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`
    : `set role anon; select set_config('request.jwt.claim.sub', '', false);`)
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  }
}

const userTables = async () =>
  (await db.query<{ t: string }>(`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v') order by 1`)).rows.map((r) => r.t)

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec('create extension if not exists pgcrypto;')
  await db.exec(readFileSync(join(import.meta.dirname, 'supabaseStub.sql'), 'utf8'))
  // Come oggi su Supabase: un solo utente (il proprietario) quando si esegue la 0008.
  await db.exec(`insert into auth.users values ('${A}');`)
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  // Poi l'intruso si registra.
  await db.exec(`insert into auth.users values ('${B}');`)
  await as(A, async () => {
    await db.exec(`insert into items (name, unit) values ('Macinato', 'kg');
      insert into products (item_id, name) select id, 'Kjøttdeig' from items;
      insert into flatmates (name) values ('Coinquilino');
      insert into receipts (chain_id, purchased_at, total) values ('rema', now(), 50);
      insert into receipt_lines (receipt_id, raw_name, line_total, item_id) select r.id, 'KJØTTDEIG', 50, i.id from receipts r, items i;
      insert into home_state (state) values ('{"budget": 3000}');
      insert into storage.objects (bucket_id, name) values ('receipts', '${A}/foto.jpg');`)
    for (const t of ['items', 'products', 'flatmates', 'receipts', 'receipt_lines']) {
      ids[t] = (await db.query<{ id: string }>(`select id from ${t} limit 1`)).rows[0].id
    }
  })
}, 60_000)

describe('proprietario', () => {
  it('la 0008 sceglie da sola l\'unico utente esistente', async () => {
    expect((await db.query('select user_id from private.owner')).rows).toEqual([{ user_id: A }])
  })

  it('il proprietario lavora come prima', async () => {
    const n = await as(A, () => db.query<{ n: number }>('select count(*)::int as n from v_line_spend'))
    expect(n.rows[0].n).toBe(1)
  })
})

describe('anonimo (solo chiave pubblica, nessun login)', () => {
  it('non legge nessuna tabella o vista', async () => {
    for (const t of await userTables()) {
      await expect(as(null, () => db.query(`select * from public.${t} limit 1`)), t).rejects.toThrow(/permission denied/)
    }
  })

  it('non scrive e non chiama funzioni', async () => {
    await expect(as(null, () => db.exec(`insert into chains (id, name) values ('x', 'x')`))).rejects.toThrow(/permission denied/)
    await expect(as(null, () => db.query(`select save_receipt('{}'::jsonb, '[]'::jsonb)`))).rejects.toThrow(/permission denied/)
    await expect(as(null, () => db.query(`select private.is_owner()`))).rejects.toThrow(/permission denied/)
  })
})

describe('intruso registrato (authenticated, non proprietario)', () => {
  it('non vede niente, nemmeno catene e categorie', async () => {
    for (const t of await userTables()) {
      const r = await as(B, () => db.query(`select * from public.${t}`))
      expect(r.rows, t).toHaveLength(0)
    }
  })

  it('non può creare righe sue (niente riempire il database)', async () => {
    await expect(as(B, () => db.exec(`insert into items (name, unit) values ('Spam', 'kg')`))).rejects.toThrow()
    await expect(as(B, () => db.exec(`insert into home_state (state) values ('{}')`))).rejects.toThrow()
    await expect(as(B, () => db.exec(`insert into receipts (chain_id, purchased_at, total) values ('rema', now(), 1)`))).rejects.toThrow()
  })

  it('non può scrivere a nome del proprietario', async () => {
    await expect(as(B, () => db.exec(`insert into items (user_id, name, unit) values ('${A}', 'Intruso', 'kg')`))).rejects.toThrow()
  })

  it('non modifica né cancella i dati del proprietario', async () => {
    const upd = await as(B, () => db.query(`update receipts set total = 0 where id = '${ids.receipts}'`))
    const del = await as(B, () => db.query(`delete from items where id = '${ids.items}'`))
    expect(upd.affectedRows).toBe(0)
    expect(del.affectedRows).toBe(0)
    const total = await as(A, () => db.query<{ total: string }>(`select total from receipts where id = '${ids.receipts}'`))
    expect(total.rows[0].total).toBe('50.00')
  })

  it('non sovrascrive uno scontrino con save_receipt', async () => {
    await expect(as(B, () => db.query(`select save_receipt($1::jsonb, '[]'::jsonb)`,
      [JSON.stringify({ id: ids.receipts, chain_id: 'kiwi', purchased_at: '2026-01-01', total: 0 })]))).rejects.toThrow()
  })

  it('non carica foto, nemmeno nella sua cartella, e non vede quelle del proprietario', async () => {
    await expect(as(B, () => db.exec(`insert into storage.objects (bucket_id, name) values ('receipts', '${B}/x.jpg')`))).rejects.toThrow()
    expect((await as(B, () => db.query(`select * from storage.objects`))).rows).toHaveLength(0)
  })

  it('non legge né si aggiunge alla tabella del proprietario', async () => {
    await expect(as(B, () => db.query(`select * from private.owner`))).rejects.toThrow(/permission denied/)
    await expect(as(B, () => db.exec(`insert into private.owner values ('${B}')`))).rejects.toThrow(/permission denied/)
    expect((await as(B, () => db.query<{ ok: boolean }>(`select private.is_owner() as ok`))).rows[0].ok).toBe(false)
  })

  it('non può cambiare permessi né regole', async () => {
    // Postgres non dà errore a un GRANT senza diritti: avvisa e non concede niente.
    await as(B, () => db.exec(`grant select on receipts to anon`))
    await expect(as(null, () => db.query(`select * from receipts`))).rejects.toThrow(/permission denied/)
    await expect(as(B, () => db.exec(`alter table receipts disable row level security`))).rejects.toThrow()
    await expect(as(B, () => db.exec(`drop policy receipts_own on receipts`))).rejects.toThrow()
  })
})

describe('riferimenti incrociati (anche se l\'intruso fosse ammesso)', () => {
  // Si toglie per un momento il blocco del proprietario: deve reggere anche il secondo muro.
  const unlocked = async (fn: () => Promise<void>) => {
    await db.exec(`delete from private.owner`)
    try { await fn() } finally { await db.exec(`insert into private.owner values ('${A}')`) }
  }

  it('non si attacca agli scontrini, voci, prodotti, righe e coinquilini altrui', async () => {
    await unlocked(async () => {
      await as(B, () => db.exec(`insert into items (name, unit) values ('Mia', 'kg'); insert into flatmates (name) values ('Mio');`))
      const attempts = [
        `insert into receipt_lines (receipt_id, raw_name, line_total) values ('${ids.receipts}', 'X', 1)`,
        `insert into products (item_id, name) values ('${ids.items}', 'X')`,
        `insert into item_mappings (raw_key, item_id) values ('x', '${ids.items}')`,
        `insert into prices (chain_id, item_id, price, price_per_unit, source, observed_at) values ('rema', '${ids.items}', 1, 1, 'receipt', current_date)`,
        `insert into prices (chain_id, item_id, price, price_per_unit, source, observed_at, receipt_line_id)
           select 'rema', id, 1, 1, 'receipt', current_date, '${ids.receipt_lines}' from items`,
        `insert into line_shares (receipt_line_id, flatmate_id, share) select '${ids.receipt_lines}', id, 1 from flatmates`,
        `insert into product_price_history (product_id, chain_id, day, price) values ('${ids.products}', 'rema', current_date, 1)`,
      ]
      for (const sql of attempts) await expect(as(B, () => db.exec(sql)), sql).rejects.toThrow()
    })
  })
})

describe('input ostili', () => {
  it('testo con SQL, HTML e caratteri strani viene salvato com\'è, senza effetti', async () => {
    const evil = `'); drop table receipts; -- <img src=x onerror=alert(1)> \u0000`.replace('\u0000', '')
    await as(A, () => db.query(`select save_receipt($1::jsonb, $2::jsonb)`, [
      JSON.stringify({ chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 1, note: evil }),
      JSON.stringify([{ raw_name: evil, line_total: 1 }]),
    ]))
    const r = await as(A, () => db.query<{ note: string }>(`select note from receipts where note is not null`))
    expect(r.rows[0].note).toBe(evil)
    expect((await db.query(`select to_regclass('public.receipts') is not null as ok`)).rows[0]).toEqual({ ok: true })
  })

  it('id falsi o tipi sbagliati vengono rifiutati', async () => {
    await expect(as(A, () => db.query(`select save_receipt($1::jsonb, '[]'::jsonb)`,
      [JSON.stringify({ id: 'not-a-uuid', chain_id: 'kiwi', purchased_at: 'ieri', total: 'tanto' })]))).rejects.toThrow()
    await expect(as(A, () => db.query(`select save_receipt($1::jsonb, '[]'::jsonb)`,
      [JSON.stringify({ chain_id: 'catena-inventata', purchased_at: '2026-12-01', total: 1 })]))).rejects.toThrow()
  })
})
