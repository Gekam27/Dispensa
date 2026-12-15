-- Dispensa: stato della Home (giorno del Lånekassen, previsioni di spesa, modalità esami, sfida di fine mese).
-- Un solo documento jsonb per utente: sono preferenze piccole che cambiano spesso forma, non dati da interrogare.

create table public.home_state (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.home_state enable row level security;
create policy home_state_own on public.home_state for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
