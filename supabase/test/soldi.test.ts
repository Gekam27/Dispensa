// @vitest-environment node
// Migrazione 0009 (Soldi, pagamenti automatici): sicurezza dell'ingresso senza login e dei permessi.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { AMOUNT_CASES } from '../../src/domain/money/amountCases'

const dir = join(import.meta.dirname, '..', 'migrations')
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const C = '00000000-0000-0000-0000-00000000000c'

let db: PGlite

async function as<T>(user: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`)
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  }
}

async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec('set role anon')
  try {
    return await fn()
  } finally {
    await db.exec('reset role')
  }
}

interface Body { chiave: string; importo?: string | null; esercente?: string | null; carta?: string | null; quando?: string | null }
/** Come il Comando Rapido: ruolo anon, argomenti con nome (PostgREST li passa così dal JSON). */
const ingest = (b: Body) => asAnon(() => db.query(
  'select public.ingest_payment(chiave => $1, importo => $2, esercente => $3, carta => $4, quando => $5)',
  [b.chiave, b.importo ?? null, b.esercente ?? null, b.carta ?? null, b.quando ?? null],
))
const newToken = (user: string, label = 'iPhone') =>
  as(user, async () => (await db.query<{ t: string }>('select public.create_payment_token($1) as t', [label])).rows[0].t)
const paymentsOf = (user: string) =>
  as(user, async () => (await db.query<{ amount_raw: string; amount_nok: string | null; merchant: string; card: string | null; status: string; flag: string | null; source: string }>(
    'select amount_raw, amount_nok, merchant, card, status, flag, source from payments order by created_at, paid_at')).rows)

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec('create extension if not exists pgcrypto;')
  await db.exec(readFileSync(join(import.meta.dirname, 'supabaseStub.sql'), 'utf8'))
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  // Rieseguibile: la seconda volta non deve dare errori.
  await db.exec(readFileSync(join(dir, '0009_soldi.sql'), 'utf8'))
  // e 0008 dopo 0009: il Comando Rapido deve restare chiamabile.
  await db.exec(readFileSync(join(dir, '0008_sicurezza.sql'), 'utf8'))
  await db.exec(`insert into auth.users values ('${A}'), ('${B}'), ('${C}');`)
}, 60_000)

describe('0009: importo', () => {
  it('private.parse_amount dà gli stessi numeri di parseAmount (TS)', async () => {
    for (const [raw, nok] of AMOUNT_CASES) {
      const r = await db.query<{ n: string | null }>('select private.parse_amount($1) as n', [raw])
      expect([raw, r.rows[0].n === null ? null : Number(r.rows[0].n)]).toEqual([raw, nok])
    }
  })
})

describe('0009: chiavi', () => {
  it('chiave dsp_ + 64 esadecimali, nel database solo l\'impronta', async () => {
    const t = await newToken(A)
    expect(t).toMatch(/^dsp_[0-9a-f]{64}$/)
    const stored = await db.query<{ n: number }>(
      `select count(*)::int as n from private.payment_tokens where token_hash = sha256(convert_to($1, 'UTF8'))`, [t])
    expect(stored.rows[0].n).toBe(1)
    const plain = await db.query<{ n: number }>(`select count(*)::int as n from private.payment_tokens where encode(token_hash, 'escape') like '%' || $1 || '%'`, [t.slice(4)])
    expect(plain.rows[0].n).toBe(0)
  })

  it('list_payment_tokens: solo le mie e mai l\'impronta', async () => {
    const rows = await as(A, async () => (await db.query<Record<string, unknown>>('select * from public.list_payment_tokens()')).rows)
    expect(rows.length).toBeGreaterThan(0)
    expect(Object.keys(rows[0]).sort()).toEqual(['created_at', 'id', 'label', 'last_used_at', 'revoked_at'])
    expect(await as(B, async () => (await db.query('select * from public.list_payment_tokens()')).rows)).toHaveLength(0)
  })

  it('al massimo 3 chiavi attive', async () => {
    await newToken(A, 'due')
    await newToken(A, 'tre')
    await expect(newToken(A, 'quattro')).rejects.toThrow(/3 chiavi/)
    const [first] = await as(A, async () => (await db.query<{ id: string }>('select id from public.list_payment_tokens() where revoked_at is null')).rows)
    await as(A, () => db.query('select public.revoke_payment_token($1)', [first.id]))
    await expect(newToken(A, 'quattro')).resolves.toMatch(/^dsp_/)
  })

  it('B non può revocare la chiave di A', async () => {
    const [a] = await as(A, async () => (await db.query<{ id: string }>('select id from public.list_payment_tokens() where revoked_at is null')).rows)
    await as(B, () => db.query('select public.revoke_payment_token($1)', [a.id]))
    const still = await as(A, async () => (await db.query<{ revoked_at: string | null }>('select revoked_at from public.list_payment_tokens() where id = $1', [a.id])).rows[0])
    expect(still.revoked_at).toBeNull()
  })

  it('anon non crea chiavi', async () => {
    await expect(asAnon(() => db.query(`select public.create_payment_token('x')`))).rejects.toThrow(/permission denied/)
  })
})

describe('0009: ingest_payment (anon, con chiave)', () => {
  let key: string
  beforeAll(async () => {
    // Utente B: chiave fresca per questi test.
    key = await newToken(B, 'iPhone di prova')
  })

  it('con una chiave valida inserisce il pagamento dell\'utente della chiave', async () => {
    await ingest({ chiave: key, importo: '312,50 kr', esercente: 'REMA 1000 SOLSIDEN', carta: 'Visa', quando: new Date().toISOString() })
    const rows = await paymentsOf(B)
    expect(rows).toEqual([{ amount_raw: '312,50 kr', amount_nok: '312.50', merchant: 'REMA 1000 SOLSIDEN', card: 'Visa', status: 'new', flag: null, source: 'auto' }])
    // A non lo vede (RLS)
    expect((await paymentsOf(A)).some((p) => p.merchant === 'REMA 1000 SOLSIDEN')).toBe(false)
    const used = await as(B, async () => (await db.query<{ last_used_at: string | null }>('select last_used_at from public.list_payment_tokens()')).rows[0])
    expect(used.last_used_at).not.toBeNull()
  })

  it('chiave sbagliata, malformata o troppo lunga: stesso errore generico', async () => {
    const wrong = 'dsp_' + '0'.repeat(64)
    for (const chiave of [wrong, 'dsp_abc', key.toUpperCase(), key + 'x', 'x'.repeat(5000), '']) {
      await expect(ingest({ chiave, importo: '10 kr', esercente: 'X' })).rejects.toThrow(/^rifiutato$/)
    }
  })

  it('input troppo lunghi e importi enormi: rifiutati', async () => {
    await expect(ingest({ chiave: key, importo: '1'.repeat(41), esercente: 'X' })).rejects.toThrow(/^rifiutato$/)
    await expect(ingest({ chiave: key, importo: '10', esercente: 'X'.repeat(201) })).rejects.toThrow(/^rifiutato$/)
    await expect(ingest({ chiave: key, importo: '10', esercente: 'X', carta: 'C'.repeat(101) })).rejects.toThrow(/^rifiutato$/)
    await expect(ingest({ chiave: key, importo: '50 001 kr', esercente: 'X' })).rejects.toThrow(/^rifiutato$/)
  })

  it('pulisce: caratteri di controllo, esercente a 80, cifre lunghe tolte dalla carta', async () => {
    await ingest({ chiave: key, importo: '20 kr', esercente: 'Kafe\u0007 \u202eLyche ' + 'x'.repeat(150), carta: 'Visa 4111 1111 1111 1111 Debit' })
    const p = (await paymentsOf(B)).at(-1)!
    expect(p.merchant.startsWith('Kafe Lyche xxx')).toBe(true)
    expect(p.merchant.length).toBe(80)
    expect(p.card).toBe('Visa Debit')
  })

  it('importo non leggibile o in valuta: salvato da sistemare, fuori dai totali', async () => {
    await ingest({ chiave: key, importo: '12,50 EUR', esercente: 'Ryanair' })
    await ingest({ chiave: key, importo: 'boh', esercente: 'Misterioso' })
    const rows = (await paymentsOf(B)).filter((p) => ['Ryanair', 'Misterioso'].includes(p.merchant))
    expect(rows.map((r) => [r.amount_raw, r.amount_nok, r.status, r.flag])).toEqual([
      ['12,50 EUR', null, 'review', 'amount'], ['boh', null, 'review', 'amount'],
    ])
  })

  it('idempotente: lo stesso scatto ripetuto nello stesso minuto si ignora', async () => {
    // Un minuto fa, secondi 10 e 40: stesso minuto ("quando" lontano da adesso diventerebbe now()).
    const minute = new Date(Date.now() - 60_000).toISOString().slice(0, 17)
    const body = { chiave: key, importo: '45 kr', esercente: 'Kiwi Moholt', carta: 'Visa', quando: minute + '10Z' }
    await ingest(body)
    await ingest({ ...body, quando: minute + '40Z' })
    expect((await paymentsOf(B)).filter((p) => p.merchant === 'Kiwi Moholt')).toHaveLength(1)
  })

  it('stesso importo e negozio entro 2 minuti ma scatto diverso: tenuto come possibile doppione', async () => {
    const t0 = Date.now() - 10 * 60_000
    await ingest({ chiave: key, importo: '39 kr', esercente: 'Espresso House', quando: new Date(t0).toISOString() })
    await ingest({ chiave: key, importo: '39 kr', esercente: 'Espresso House', quando: new Date(t0 + 90_000).toISOString() })
    const rows = (await paymentsOf(B)).filter((p) => p.merchant === 'Espresso House')
    expect(rows.map((r) => [r.status, r.flag])).toEqual([['new', null], ['review', 'duplicate']])
  })

  it('chiave revocata: rifiutata', async () => {
    const k = await newToken(C, 'da revocare')
    await ingest({ chiave: k, importo: '1 kr', esercente: 'Prima' })
    const id = await as(C, async () => (await db.query<{ id: string }>(`select id from public.list_payment_tokens() where label = 'da revocare'`)).rows[0].id)
    await as(C, () => db.query('select public.revoke_payment_token($1)', [id]))
    await expect(ingest({ chiave: k, importo: '1 kr', esercente: 'Dopo' })).rejects.toThrow(/^rifiutato$/)
    expect((await paymentsOf(C)).map((p) => p.merchant)).toContain('Prima')
    expect((await paymentsOf(C)).map((p) => p.merchant)).not.toContain('Dopo')
  })

  it('limite: al massimo 30 all\'ora per chiave', async () => {
    const k = await newToken(C, 'limite')
    for (let i = 0; i < 30; i++) await ingest({ chiave: k, importo: `${i + 1} kr`, esercente: `Spam ${i}` })
    await expect(ingest({ chiave: k, importo: '99 kr', esercente: 'Spam 31' })).rejects.toThrow(/^rifiutato$/)
  })
})

describe('0009: permessi', () => {
  it('anon non legge pagamenti, regole, chiavi né lo schema private', async () => {
    await expect(asAnon(() => db.query('select * from public.payments'))).rejects.toThrow(/permission denied/)
    await expect(asAnon(() => db.query('select * from public.merchant_rules'))).rejects.toThrow(/permission denied/)
    await expect(asAnon(() => db.query('select * from private.payment_tokens'))).rejects.toThrow(/permission denied/)
    await expect(asAnon(() => db.query(`insert into public.payments (user_id, merchant) values ('${A}', 'x')`))).rejects.toThrow(/permission denied/)
    await expect(asAnon(() => db.query(`select private.parse_amount('1')`))).rejects.toThrow(/permission denied/)
  })

  it('l\'app (authenticated) non legge le chiavi in private', async () => {
    await expect(as(A, () => db.query('select * from private.payment_tokens'))).rejects.toThrow(/permission denied/)
  })

  it('has_function_privilege(anon): vero SOLO per ingest_payment', async () => {
    const r = await db.query<{ f: string }>(`
      select n.nspname || '.' || p.proname as f
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')`)
    expect(r.rows.map((x) => x.f)).toEqual(['public.ingest_payment'])
  })

  it('anon non può più chiamare save_receipt; authenticated sì', async () => {
    const q = `select has_function_privilege($1, 'public.save_receipt(jsonb, jsonb, jsonb)', 'execute') as ok`
    expect((await db.query<{ ok: boolean }>(q, ['anon'])).rows[0].ok).toBe(false)
    expect((await db.query<{ ok: boolean }>(q, ['authenticated'])).rows[0].ok).toBe(true)
    expect((await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.ingest_payment(text, text, text, text, text)', 'execute') as ok`)).rows[0].ok).toBe(false)
  })

  it('funzioni create in futuro: non eseguibili da anon', async () => {
    await db.exec('create function public.zz_future() returns int language sql as $$ select 1 $$')
    const r = await db.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.zz_future()', 'execute') as ok`)
    await db.exec('drop function public.zz_future()')
    expect(r.rows[0].ok).toBe(false)
  })

  it('RLS: B non vede pagamenti e regole di A, e non scrive a nome di A', async () => {
    await as(A, () => db.exec(`insert into merchant_rules (merchant_key, category) values ('kafe lyche', 'fuori')`))
    await as(A, () => db.exec(`insert into payments (merchant, amount_nok, source) values ('Manuale A', 10, 'manual')`))
    expect(await as(B, async () => (await db.query('select * from merchant_rules')).rows)).toHaveLength(0)
    expect((await paymentsOf(B)).some((p) => p.merchant === 'Manuale A')).toBe(false)
    await expect(as(B, () => db.exec(`insert into payments (user_id, merchant) values ('${A}', 'Intruso')`))).rejects.toThrow()
    await expect(as(B, () => db.exec(`insert into merchant_rules (user_id, merchant_key, category) values ('${A}', 'x', 'altro')`))).rejects.toThrow()
    const n = await as(B, async () => (await db.query(`update payments set merchant = 'hack' where merchant = 'Manuale A' returning id`)).rows.length)
    expect(n).toBe(0)
  })

  it('total_budget in user_settings', async () => {
    await as(A, () => db.exec(`insert into user_settings (total_budget) values (12000) on conflict (user_id) do update set total_budget = 12000`))
    const r = await as(A, () => db.query<{ total_budget: string }>('select total_budget from user_settings'))
    expect(r.rows[0].total_budget).toBe('12000.00')
  })
})

describe('0009 + 0008_sicurezza: solo il proprietario', () => {
  it('con private.owner = C, B non crea chiavi e le chiavi di B vengono rifiutate', async () => {
    const keyB = await newToken(B, 'prima del proprietario')
    await db.exec(`insert into private.owner values ('${C}') on conflict do nothing`)
    try {
      await expect(newToken(B, 'dopo')).rejects.toThrow(/Accesso richiesto/)
      await expect(ingest({ chiave: keyB, importo: '10 kr', esercente: 'REMA 1000' })).rejects.toThrow(/rifiutato/)
      expect(await as(B, async () => (await db.query('select * from payments')).rows)).toHaveLength(0)
      await expect(newToken(C, 'proprietario')).resolves.toMatch(/^dsp_/)
    } finally {
      await db.exec('delete from private.owner')
    }
  })

  it('un pagamento non può puntare allo scontrino di un altro utente', async () => {
    const r = await as(B, async () => (await db.query<{ id: string }>(
      `insert into receipts (chain_id, purchased_at, total) values ('rema', now(), 10) returning id`)).rows[0])
    await expect(as(A, () => db.exec(`insert into payments (merchant, amount_nok, source, receipt_id) values ('x', 10, 'manual', '${r.id}')`))).rejects.toThrow()
  })
})
