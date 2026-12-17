-- Dispensa: scheda Soldi e pagamenti Apple Pay automatici.
--
-- Cosa aggiunge:
--   * public.payments: ogni spesa (arrivata da sola dal Comando Rapido o aggiunta a mano);
--   * public.merchant_rules: "questo negozio = questa categoria", imparato dalle correzioni;
--   * private.payment_tokens: le chiavi dei dispositivi, salvate solo come impronta sha256;
--   * public.ingest_payment(...): l'UNICA funzione chiamabile senza login (ruolo anon). Serve al
--     Comando Rapido per "imbucare" una spesa con la sua chiave. Non legge e non restituisce niente;
--   * create/list/revoke_payment_token: gestione delle chiavi dall'app (solo utente autenticato);
--   * user_settings.total_budget: budget di tutte le spese del mese (monthly_budget resta la busta Spesa);
--   * stretta sui permessi: nessuna funzione eseguibile da anon tranne ingest_payment.
--
-- Si esegue nel SQL Editor dopo 0001-0008 (serve private.is_owner() di 0008_sicurezza.sql) e si può
-- rieseguire senza problemi. ATTENZIONE: se riesegui 0008_sicurezza.sql (toglie ad anon ogni funzione),
-- riesegui anche questa, altrimenti il Comando Rapido viene rifiutato.
--
-- DOPO averla eseguita, controlla i permessi con questa query (atteso: una sola riga, ingest_payment):
--
--   select n.nspname || '.' || p.proname as funzione
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute');
--
-- e questa (attese tutte false):
--
--   select has_table_privilege('anon', 'public.payments', 'select') as anon_legge_pagamenti,
--          has_table_privilege('anon', 'public.merchant_rules', 'select') as anon_legge_regole,
--          has_schema_privilege('anon', 'private', 'usage') as anon_vede_private,
--          has_table_privilege('authenticated', 'private.payment_tokens', 'select') as app_legge_chiavi;

-- ───────────────────────── Budget totale ─────────────────────────

alter table public.user_settings add column if not exists total_budget numeric(10, 2);
alter table public.user_settings drop constraint if exists user_settings_total_budget_check;
alter table public.user_settings add constraint user_settings_total_budget_check check (total_budget is null or total_budget >= 0);

-- ───────────────────────── Chiavi dei dispositivi (schema privato) ─────────────────────────

-- Schema NON esposto dalle API (non è nella lista "Exposed schemas" di Supabase) e senza permessi:
-- la tabella delle chiavi non ha nessun permesso: ci entrano solo le funzioni security definer qui sotto.
-- (authenticated tiene l'USAGE dato da 0008_sicurezza.sql: serve a chiamare private.is_owner() nelle policy.)
create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;

create table if not exists private.payment_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  -- sha256 della chiave "dsp_" + 64 esadecimali: la chiave in chiaro non viene mai salvata.
  token_hash bytea not null unique,
  label text not null default 'iPhone' check (char_length(label) between 1 and 40),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists payment_tokens_user on private.payment_tokens (user_id);
-- RLS attiva e nessuna policy: nessun ruolo delle API può leggerla, neanche se un giorno lo schema venisse esposto.
alter table private.payment_tokens enable row level security;
revoke all on private.payment_tokens from public, anon, authenticated;

-- ───────────────────────── Pagamenti e regole ─────────────────────────

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text not null default 'manual' check (source in ('auto', 'manual')),
  -- Importo così come l'ha passato l'iPhone ("312,50 kr"): non si perde mai, anche se non si legge.
  amount_raw text check (char_length(amount_raw) <= 40),
  -- Importo in corone; null = da leggere (non conta nei totali finché non lo correggi). Negativo = rimborso.
  amount_nok numeric(10, 2) check (amount_nok is null or abs(amount_nok) <= 50000),
  merchant text not null default '' check (char_length(merchant) <= 80),
  card text check (char_length(card) <= 40),
  paid_at timestamptz not null default now(),
  -- Categoria Soldi scelta da te (null = quella indovinata dall'esercente).
  category text check (category in ('spesa', 'fuori', 'trasporti', 'casa', 'abbonamenti', 'svago', 'salute', 'altro')),
  chain_id text references public.chains on delete set null,
  -- new = arrivato da solo, da controllare (conta nel budget); ok = controllato; review = da sistemare; ignored = non è una spesa.
  status text not null default 'ok' check (status in ('new', 'ok', 'review', 'ignored')),
  flag text check (flag in ('amount', 'duplicate')),
  note text check (char_length(note) <= 200),
  -- Scontrino della stessa spesa: con l'abbinamento lo scontrino non si conta due volte.
  receipt_id uuid unique references public.receipts on delete set null,
  -- Chiave che l'ha imbucato (per il limite di richieste) e impronta anti-doppione.
  token_id uuid,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists payments_user_paid on public.payments (user_id, paid_at desc);
create index if not exists payments_token_created on public.payments (token_id, created_at) where token_id is not null;

create table if not exists public.merchant_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  merchant_key text not null check (char_length(merchant_key) between 1 and 80),
  category text not null check (category in ('spesa', 'fuori', 'trasporti', 'casa', 'abbonamenti', 'svago', 'salute', 'altro')),
  chain_id text references public.chains on delete set null,
  updated_at timestamptz not null default now(),
  unique (user_id, merchant_key)
);

-- RLS esplicita: ognuno legge e scrive solo le sue righe.
alter table public.payments enable row level security;
alter table public.merchant_rules enable row level security;
drop policy if exists payments_own on public.payments;
create policy payments_own on public.payments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists merchant_rules_own on public.merchant_rules;
create policy merchant_rules_own on public.merchant_rules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Solo il proprietario (come 0008_sicurezza.sql): policy restrittive che si sommano a quelle sopra.
drop policy if exists payments_solo_proprietario on public.payments;
create policy payments_solo_proprietario on public.payments as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
drop policy if exists merchant_rules_solo_proprietario on public.merchant_rules;
create policy merchant_rules_solo_proprietario on public.merchant_rules as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- Lo scontrino abbinato deve essere dello stesso utente (le chiavi esterne non guardano RLS).
drop trigger if exists stesso_proprietario on public.payments;
create trigger stesso_proprietario before insert or update on public.payments
  for each row execute function public.stesso_proprietario('receipt_id', 'receipts');

revoke all on public.payments, public.merchant_rules from public, anon;
grant select, insert, update, delete on public.payments, public.merchant_rules to authenticated;
grant all on public.payments, public.merchant_rules to service_role;

-- ───────────────────────── Funzioni di servizio (private) ─────────────────────────

-- Importo in corone da un testo come "312,50 kr", "kr 1 234,50", "NOK 1,234.50", "100,-", "-45,00".
-- null se non si legge o se la valuta non è la corona. Gemello in TS: src/domain/money/amount.ts (stessi casi nei test).
create or replace function private.parse_amount(p_raw text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text;
  neg boolean;
  m text[];
  digits text;
begin
  if p_raw is null or char_length(p_raw) > 40 then
    return null;
  end if;
  -- spazi speciali (U+00A0, U+202F, U+2009) e segno meno tipografico (U+2212)
  s := upper(translate(p_raw, U&'\00A0\202F\2009\2212', '   -'));
  if s ~ '(EUR|€|USD|\$|SEK|DKK|GBP|£)' then
    return null;
  end if;
  s := regexp_replace(s, '[.,]-', '', 'g');
  neg := position('-' in s) > 0;
  s := regexp_replace(s, '[^0-9.,]', '', 'g');
  if s !~ '[0-9]' then
    return null;
  end if;
  -- l'ultimo separatore seguito da 1-2 cifre è il decimale; gli altri separano le migliaia
  m := regexp_match(s, '^(.*)[.,]([0-9]{1,2})$');
  if m is not null then
    digits := regexp_replace(m[1], '[^0-9]', '', 'g') || '.' || m[2];
  else
    digits := regexp_replace(s, '[^0-9]', '', 'g');
  end if;
  if left(digits, 1) = '.' then
    digits := '0' || digits;
  end if;
  return case when neg then -1 else 1 end * digits::numeric;
end;
$$;

-- Testo pulito: via i caratteri di controllo e quelli invisibili di direzione, spazi compattati.
create or replace function private.clean_text(p text, p_max int)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(p, ''),
    U&'[\0001-\001F\007F-\009F\200B-\200F\202A-\202E\2066-\2069\FEFF]', ' ', 'g'), '\s+', ' ', 'g')), p_max)
$$;

-- ───────────────────────── Ingresso dal Comando Rapido ─────────────────────────

-- POST {SUPABASE_URL}/rest/v1/rpc/ingest_payment con header apikey (chiave publishable) e corpo JSON:
--   {"chiave": "dsp_…", "importo": "312,50 kr", "esercente": "REMA 1000", "carta": "Visa", "quando": "2026-12-17T21:00:00+01:00"}
-- L'utente di destinazione viene SOLO dalla riga della chiave. Ogni rifiuto dà lo stesso errore generico.
create or replace function public.ingest_payment(
  chiave text,
  importo text,
  esercente text,
  carta text default null,
  quando text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  v_amount numeric;
  v_merchant text;
  v_card text;
  v_at timestamptz;
  v_key text;
  v_status text := 'new';
  v_flag text;
begin
  -- 1. lunghezze, prima di tutto
  if chiave is null or char_length(chiave) <> 68 or chiave !~ '^dsp_[0-9a-f]{64}$'
     or char_length(coalesce(importo, '')) > 40 or char_length(coalesce(esercente, '')) > 200
     or char_length(coalesce(carta, '')) > 100 or char_length(coalesce(quando, '')) > 40 then
    raise exception 'rifiutato';
  end if;

  -- 2. la chiave: deve esistere e non essere revocata. Lock sulla riga: le richieste di una chiave vanno in fila.
  select id, user_id into t
  from private.payment_tokens
  where token_hash = pg_catalog.sha256(convert_to(chiave, 'UTF8')) and revoked_at is null
  for update;
  if not found then
    raise exception 'rifiutato';
  end if;
  -- la chiave deve essere del proprietario (private.owner, 0008_sicurezza.sql), se è stato scelto
  if exists (select 1 from private.owner) and not exists (select 1 from private.owner o where o.user_id = t.user_id) then
    raise exception 'rifiutato';
  end if;

  -- 3. limite: 30 all'ora e 150 al giorno per chiave
  if (select count(*) from public.payments p where p.token_id = t.id and p.created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.payments p where p.token_id = t.id and p.created_at > now() - interval '1 day') >= 150 then
    raise exception 'rifiutato';
  end if;

  -- 4. pulizia dei dati
  v_merchant := private.clean_text(esercente, 80);
  if v_merchant = '' then
    v_merchant := 'Senza nome';
  end if;
  -- della carta solo l'etichetta: via ogni sequenza lunga di cifre (6 o più)
  v_card := nullif(private.clean_text(regexp_replace(private.clean_text(carta, 100), '[0-9]([ -]?[0-9]){5,}', '', 'g'), 40), '');
  importo := nullif(private.clean_text(importo, 40), '');
  v_amount := private.parse_amount(importo);
  if v_amount is not null and abs(v_amount) > 50000 then
    raise exception 'rifiutato';
  end if;
  begin
    v_at := quando::timestamptz;
  exception when others then
    v_at := null;
  end;
  if v_at is null or v_at > now() + interval '1 day' or v_at < now() - interval '30 days' then
    v_at := now();
  end if;

  -- 5. doppioni: lo stesso scatto ripetuto (stesso minuto) si ignora...
  v_key := encode(pg_catalog.sha256(convert_to(
    chiave || '|' || coalesce(importo, '') || '|' || v_merchant || '|' || to_char(date_trunc('minute', v_at at time zone 'UTC'), 'YYYY-MM-DD"T"HH24:MI'),
    'UTF8')), 'hex');
  if exists (select 1 from public.payments p where p.dedupe_key = v_key) then
    return;
  end if;

  if v_amount is null then
    v_status := 'review';
    v_flag := 'amount';
  -- ...stesso importo e negozio entro 2 minuti ma chiave diversa: si tiene, da controllare (due caffè sono veri)
  elsif exists (
    select 1 from public.payments p
    where p.user_id = t.user_id and p.amount_raw is not distinct from importo and p.merchant = v_merchant
      and p.paid_at between v_at - interval '2 minutes' and v_at + interval '2 minutes'
  ) then
    v_status := 'review';
    v_flag := 'duplicate';
  end if;

  insert into public.payments (user_id, source, amount_raw, amount_nok, merchant, card, paid_at, status, flag, token_id, dedupe_key)
  values (t.user_id, 'auto', importo, v_amount, v_merchant, v_card, v_at, v_status, v_flag, t.id, v_key)
  on conflict (dedupe_key) do nothing;

  update private.payment_tokens set last_used_at = now() where id = t.id;
end;
$$;

-- ───────────────────────── Gestione delle chiavi (dall'app) ─────────────────────────

-- Crea una chiave e la restituisce in chiaro UNA volta. Al massimo 3 chiavi attive.
create or replace function public.create_payment_token(p_label text default 'iPhone')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_label text;
  v_token text;
begin
  if uid is null or not private.is_owner() then
    raise exception 'Accesso richiesto';
  end if;
  if (select count(*) from private.payment_tokens where user_id = uid and revoked_at is null) >= 3 then
    raise exception 'Hai già 3 chiavi attive: revocane una prima di crearne un''altra.';
  end if;
  v_label := coalesce(nullif(private.clean_text(p_label, 40), ''), 'iPhone');
  -- 64 esadecimali da due uuid casuali (generatore crittografico di Postgres, senza pgcrypto)
  v_token := 'dsp_' || encode(pg_catalog.sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex');
  insert into private.payment_tokens (user_id, token_hash, label)
  values (uid, pg_catalog.sha256(convert_to(v_token, 'UTF8')), v_label);
  return v_token;
end;
$$;

-- Le tue chiavi, senza impronta.
create or replace function public.list_payment_tokens()
returns table (id uuid, label text, created_at timestamptz, last_used_at timestamptz, revoked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.label, t.created_at, t.last_used_at, t.revoked_at
  from private.payment_tokens t
  where t.user_id = auth.uid()
  order by t.revoked_at is not null, t.created_at desc
$$;

create or replace function public.revoke_payment_token(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.payment_tokens set revoked_at = now()
  where id = p_id and user_id = auth.uid() and revoked_at is null
$$;

-- ───────────────────────── Permessi delle funzioni ─────────────────────────

-- In Postgres ogni funzione nuova è eseguibile da PUBLIC (quindi anche da anon). Lo togliamo:
-- per le funzioni che creerai d'ora in poi (default globale del ruolo che esegue questo file)...
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
-- (Su Supabase anche il ruolo di sistema supabase_admin ha default che danno EXECUTE ad anon: non si
--  possono cambiare da qui, per questo sotto si tolgono a mano a ogni funzione e la query in cima lo verifica.)

-- ...e per tutte quelle che esistono già, save_receipt compresa.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
  loop
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
end $$;

-- Le funzioni private: solo per uso interno (le usano le funzioni security definer, che girano come proprietario).
revoke all on function private.parse_amount(text) from public, anon, authenticated;
revoke all on function private.clean_text(text, int) from public, anon, authenticated;

-- Il Comando Rapido (senza login): solo questa.
revoke all on function public.ingest_payment(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ingest_payment(text, text, text, text, text) to anon;

-- L'app (utente autenticato).
revoke all on function public.create_payment_token(text) from public, anon;
revoke all on function public.list_payment_tokens() from public, anon;
revoke all on function public.revoke_payment_token(uuid) from public, anon;
grant execute on function public.create_payment_token(text) to authenticated;
grant execute on function public.list_payment_tokens() to authenticated;
grant execute on function public.revoke_payment_token(uuid) to authenticated;
grant execute on function public.save_receipt(jsonb, jsonb, jsonb) to authenticated;
