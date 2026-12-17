-- Dispensa: permessi espliciti per le API di Supabase.
-- I progetti Supabase nuovi non danno più in automatico i permessi sulle tabelle del
-- schema public ai ruoli delle API (errore "permission denied for view v_line_spend").
-- Qui li diamo a mano. Chi vede cosa lo decidono sempre le regole RLS già create:
-- ogni utente autenticato legge e scrive solo le righe col proprio user_id;
-- catene e categorie sono in sola lettura. Il ruolo anon (non autenticato) non riceve niente.
-- Si può rieseguire senza problemi.

grant usage on schema public to authenticated, service_role;

-- App (utente autenticato): tabelle e viste, filtrate da RLS.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Cron di GitHub Actions (chiave service_role, salta RLS).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Stesse regole per le tabelle che arriveranno con le prossime migrazioni.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- Ogni tabella con RLS attiva (se mancasse, l'utente vedrebbe tutto: meglio controllare).
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
