-- Dispensa: blindatura (audit di sicurezza del 17/12/2026). Si può rieseguire senza danni.
--
-- 1. Solo il proprietario. La chiave publishable è pubblica (sta nel JavaScript del sito) e, se
--    la registrazione è aperta, chiunque può crearsi un account. RLS già separa i dati per utente,
--    ma un estraneo potrebbe comunque riempire il database o lo storage. Qui ogni tabella e il
--    bucket delle foto accettano SOLO l'utente scritto in private.owner (riempita da sola con
--    l'unico utente che esiste oggi). Le policy sono RESTRICTIVE: si aggiungono a quelle esistenti.
-- 2. Niente riferimenti incrociati: una riga può puntare solo a righe dello stesso utente
--    (le chiavi esterne di Postgres non guardano RLS).
-- 3. Anon non ha nessun permesso, nemmeno in futuro.
-- 4. Foto: solo immagini, al massimo 15 MB.

-- ───────────────────────── 1. Solo il proprietario ─────────────────────────

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists private.owner (
  user_id uuid primary key references auth.users on delete cascade
);
revoke all on private.owner from public, anon, authenticated;

-- Se c'è un solo utente è lui il proprietario. Con più utenti va scelto a mano:
--   insert into private.owner values ('<il tuo id da Authentication › Users>');
insert into private.owner (user_id)
select id from auth.users where (select count(*) from auth.users) = 1
on conflict do nothing;

do $$
begin
  if not exists (select 1 from private.owner) then
    raise warning 'private.owner è vuota: aggiungi il tuo id utente (vedi commento sopra), altrimenti il blocco non è attivo.';
  end if;
end $$;

-- Vero se chi chiama è il proprietario (o se il proprietario non è ancora stato scelto).
create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.owner o where o.user_id = auth.uid())
      or not exists (select 1 from private.owner)
$$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_solo_proprietario', t);
    execute format($p$create policy %I on public.%I as restrictive for all to authenticated
                     using ((select private.is_owner())) with check ((select private.is_owner()))$p$,
                   t || '_solo_proprietario', t);
  end loop;
end $$;

drop policy if exists receipts_photos_solo_proprietario on storage.objects;
create policy receipts_photos_solo_proprietario on storage.objects as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- ───────────────────────── 2. Niente riferimenti incrociati ─────────────────────────

-- Argomenti: coppie colonna, tabella. La riga puntata deve avere lo stesso user_id.
-- security invoker: chi chiama non vede le righe altrui (RLS), quindi non le può nemmeno puntare.
create or replace function public.stesso_proprietario()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  i int := 0;
  val text;
  owner uuid;
begin
  while i < tg_nargs loop
    val := to_jsonb(new) ->> tg_argv[i];
    if val is not null then
      execute format('select user_id from public.%I where id = $1', tg_argv[i + 1]) into owner using val::uuid;
      if owner is distinct from new.user_id then
        raise exception 'riferimento non valido: %.% punta a una riga di un altro utente', tg_table_name, tg_argv[i]
          using errcode = '42501';
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end;
$$;
revoke all on function public.stesso_proprietario() from public, anon;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('products',              array['item_id', 'items']),
    ('item_mappings',         array['item_id', 'items', 'product_id', 'products']),
    ('receipt_lines',         array['receipt_id', 'receipts', 'item_id', 'items', 'product_id', 'products']),
    ('prices',                array['item_id', 'items', 'product_id', 'products', 'receipt_line_id', 'receipt_lines']),
    ('line_shares',           array['receipt_line_id', 'receipt_lines', 'flatmate_id', 'flatmates']),
    ('product_price_history', array['product_id', 'products']),
    ('size_changes',          array['product_id', 'products'])
  ) as v(tab, args)
  loop
    if to_regclass('public.' || r.tab) is not null then
      execute format('drop trigger if exists stesso_proprietario on public.%I', r.tab);
      execute format('create trigger stesso_proprietario before insert or update on public.%I
                        for each row execute function public.stesso_proprietario(%s)',
                     r.tab, (select string_agg(quote_literal(a), ', ') from unnest(r.args) a));
    end if;
  end loop;
end $$;

-- ───────────────────────── 3. Anon: niente ─────────────────────────

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

-- ───────────────────────── 4. Foto ─────────────────────────

update storage.buckets
set public = false, file_size_limit = 15728640, allowed_mime_types = array['image/*']
where id = 'receipts';

-- Eccezione: il Comando Rapido dei pagamenti (0009_soldi.sql) deve restare chiamabile senza login.
-- Così 0008 e 0009 si possono rieseguire in qualsiasi ordine.
do $$
begin
  if to_regprocedure('public.ingest_payment(text,text,text,text,text)') is not null then
    grant execute on function public.ingest_payment(text,text,text,text,text) to anon;
  end if;
end $$;
