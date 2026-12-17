// @vitest-environment node
// Esegue tutte le migrazioni su un Postgres in memoria (PGlite) con un finto Supabase,
// poi controlla che RLS separi gli utenti e che le viste diano i numeri giusti.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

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
  await db.exec(`insert into auth.users values ('${A}'), ('${B}');`)
}, 60_000)

describe('migrazioni', () => {
  it('carica catene e categorie', async () => {
    const chains = await as(A, () => db.query<{ id: string }>('select id from chains order by sort'))
    expect(chains.rows.map((r) => r.id)).toContain('rema')
    const cats = await as(A, () => db.query('select id from categories'))
    expect(cats.rows.length).toBeGreaterThan(5)
  })

  it('permessi espliciti (0007): anon non legge niente, service_role sì', async () => {
    await db.exec('set role anon')
    try {
      await expect(db.query('select 1 from v_line_spend')).rejects.toThrow(/permission denied/)
    } finally {
      await db.exec('reset role')
    }
    await db.exec('set role service_role')
    try {
      expect((await db.query('select count(*) from chains')).rows.length).toBe(1)
    } finally {
      await db.exec('reset role')
    }
  })

  it('RLS: ogni utente vede solo i suoi dati', async () => {
    await as(A, () => db.exec(`insert into items (name, unit) values ('Macinato', 'kg')`))
    const mine = await as(A, () => db.query('select * from items'))
    const theirs = await as(B, () => db.query('select * from items'))
    expect(mine.rows).toHaveLength(1)
    expect(theirs.rows).toHaveLength(0)
    await expect(
      as(B, () => db.exec(`insert into items (user_id, name) values ('${A}', 'Intruso')`)),
    ).rejects.toThrow()
  })

  it('v_line_spend toglie il pant e applica il bonus fedeltà', async () => {
    const spend = await as(A, async () => {
      await db.exec(`
        insert into loyalty_settings (program, percent) values ('ae', 2);
        with r as (insert into receipts (chain_id, purchased_at, total) values ('rema', now(), 103) returning id)
        insert into receipt_lines (receipt_id, raw_name, line_total, is_pant)
        select id, 'KJØTTDEIG 400G', 100, false from r union all
        select id, 'PANT', 3, true from r;`)
      return db.query<{ real_total: string; line_total: string }>('select line_total, real_total from v_line_spend')
    })
    expect(spend.rows).toHaveLength(1)
    expect(Number(spend.rows[0].real_total)).toBe(98)
  })

  it('v_current_prices: lo scontrino vince sull\'API anche se più vecchio', async () => {
    const rows = await as(A, async () => {
      await db.exec(`
        insert into prices (chain_id, item_id, price, price_per_unit, source, observed_at)
        select 'kiwi', id, 50, 125, 'receipt', current_date - 10 from items where name = 'Macinato';
        insert into prices (chain_id, item_id, price, price_per_unit, source, observed_at)
        select 'kiwi', id, 45, 112.5, 'api', current_date from items where name = 'Macinato';`)
      return db.query<{ source: string; price_per_unit: string }>('select source, price_per_unit from v_current_prices')
    })
    expect(rows.rows).toEqual([{ source: 'receipt', price_per_unit: '125.00' }])
  })

  it('foto: solo nella propria cartella', async () => {
    await as(A, () => db.exec(`insert into storage.objects (bucket_id, name) values ('receipts', '${A}/x.jpg')`))
    await expect(
      as(A, () => db.exec(`insert into storage.objects (bucket_id, name) values ('receipts', '${B}/x.jpg')`)),
    ).rejects.toThrow()
  })
})

describe('v_product_prices', () => {
  it('un prezzo per prodotto e catena, lo scontrino prima', async () => {
    const rows = await as(A, async () => {
      await db.exec(`
        insert into products (item_id, name, brand, is_store_brand) select id, 'First Price kjøttdeig', 'First Price', true from items where name = 'Macinato';
        insert into prices (chain_id, item_id, product_id, price, price_per_unit, source, observed_at)
        select 'kiwi', item_id, id, 40, 100, 'api', current_date from products;
        insert into prices (chain_id, item_id, product_id, price, price_per_unit, source, observed_at)
        select 'kiwi', item_id, id, 38, 95, 'api', current_date - 3 from products;`)
      return db.query<{ price_per_unit: string }>('select price_per_unit from v_product_prices')
    })
    expect(rows.rows).toEqual([{ price_per_unit: '100.00' }])
  })
})

describe('save_receipt', () => {
  const call = (receipt: object, lines: object[], prices: object[] = []) =>
    db.query<{ id: string }>('select id from save_receipt($1::jsonb, $2::jsonb, $3::jsonb)', [JSON.stringify(receipt), JSON.stringify(lines), JSON.stringify(prices)])
  const L1 = '11111111-1111-4111-8111-111111111111'
  const L2 = '22222222-2222-4222-8222-222222222222'

  it('salva scontrino, righe e prezzi insieme', async () => {
    const out = await as(A, async () => {
      const item = (await db.query<{ id: string }>(`select id from items where name = 'Macinato'`)).rows[0].id
      const r = await call(
        { chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 50 },
        [{ id: L1, raw_name: 'KJØTTDEIG 400G', item_id: item, quantity: 1, unit_size: 0.4, unit: 'kg', line_total: 50 }],
        [{ chain_id: 'kiwi', item_id: item, price: 50, price_per_unit: 125, observed_at: '2026-12-01', receipt_line_id: L1 }],
      )
      const id = r.rows[0].id
      const lines = await db.query('select * from receipt_lines where receipt_id = $1', [id])
      const prices = await db.query('select * from prices where receipt_line_id = $1', [L1])
      return { id, lines: lines.rows.length, prices: prices.rows.length }
    })
    expect(out).toMatchObject({ lines: 1, prices: 1 })

    // Una riga non valida (unità sbagliata) fa fallire tutto: le righe vecchie restano.
    await expect(as(A, () => call(
      { id: out.id, chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z', total: 60 },
      [{ id: L2, raw_name: 'X', line_total: 60, unit: 'tonnellate' }],
    ))).rejects.toThrow()
    const after = await as(A, async () => ({
      total: (await db.query<{ total: string }>('select total from receipts where id = $1', [out.id])).rows[0].total,
      lines: (await db.query('select * from receipt_lines where receipt_id = $1', [out.id])).rows.length,
    }))
    expect(after).toEqual({ total: '50.00', lines: 1 })
  })

  it('RLS: non si può sovrascrivere lo scontrino di un altro', async () => {
    const id = (await as(A, () => db.query<{ id: string }>('select id from receipts limit 1'))).rows[0].id
    await expect(as(B, () => call({ id, chain_id: 'rema', purchased_at: '2026-12-02T10:00:00Z', total: 1 }, []))).rejects.toThrow()
  })
})

describe('storico prodotti, confezioni e negozi (0005)', () => {
  it('ognuno vede solo i suoi e la chiave evita i doppioni', async () => {
    await as(A, () => db.exec(`
      insert into product_price_history (product_id, chain_id, day, price) select id, 'kiwi', '2026-12-01', 39.9 from products limit 1;
      insert into size_changes (product_id, old_size, new_size, unit) select id, 0.5, 0.45, 'kg' from products limit 1;
      insert into stores (id, chain_id, name, opening_hours) values ('42', 'bunnpris', 'Bunnpris Torggata', '{"sunday": "10:00-21:00"}');`))
    await expect(as(A, () => db.exec(`insert into product_price_history (product_id, chain_id, day, price)
      select id, 'kiwi', '2026-12-01', 35 from products limit 1`))).rejects.toThrow()
    const mine = await as(A, () => db.query<{ n: number }>(`select (select count(*) from product_price_history)::int + (select count(*) from size_changes)::int + (select count(*) from stores)::int as n`))
    const theirs = await as(B, () => db.query<{ n: number }>(`select (select count(*) from product_price_history)::int + (select count(*) from size_changes)::int + (select count(*) from stores)::int as n`))
    expect(mine.rows[0].n).toBe(3)
    expect(theirs.rows[0].n).toBe(0)
  })
})

describe('home_state', () => {
  it('un documento per utente, upsert sulla chiave, privato', async () => {
    await as(A, () => db.exec(`insert into home_state (state) values ('{"payday_day": 20}')
      on conflict (user_id) do update set state = excluded.state`))
    await as(A, () => db.exec(`insert into home_state (state) values ('{"payday_day": 15}')
      on conflict (user_id) do update set state = excluded.state`))
    const mine = await as(A, () => db.query<{ state: { payday_day: number } }>('select state from home_state'))
    expect(mine.rows).toEqual([{ state: { payday_day: 15 } }])
    const theirs = await as(B, () => db.query('select * from home_state'))
    expect(theirs.rows).toHaveLength(0)
  })
})
