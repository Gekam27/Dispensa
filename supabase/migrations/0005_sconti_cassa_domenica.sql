-- Dispensa: "Vero sconto?", controllo cassa e "tassa della domenica".
-- Si può rieseguire senza danni.

-- Storico prezzi per prodotto e catena (da Kassalapp prices-bulk, fino a 90 giorni).
-- Serve a smascherare i finti sconti e a controllare i prezzi in cassa.
create table if not exists public.product_price_history (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid not null references public.products on delete cascade,
  chain_id text not null references public.chains,
  day date not null,
  price numeric(10, 2) not null,               -- prezzo a scaffale della confezione quel giorno (minimo del giorno)
  primary key (user_id, product_id, chain_id, day)
);
create index if not exists pph_product on public.product_price_history (user_id, product_id, chain_id, day desc);

-- Confezioni rimpicciolite: stesso EAN, contenuto diverso da quello salvato.
create table if not exists public.size_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid not null references public.products on delete cascade,
  old_size numeric(10, 3) not null,
  new_size numeric(10, 3) not null,
  unit text check (unit in ('kg', 'l', 'pz')),
  price_before numeric(10, 2),
  price_after numeric(10, 2),
  detected_at date not null default current_date,
  unique (user_id, product_id, detected_at)
);

-- Negozi fisici vicino a casa, con orari (Kassalapp /physical-stores), per la tassa della domenica.
create table if not exists public.stores (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,                            -- id Kassalapp del negozio
  chain_id text references public.chains,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  opening_hours jsonb not null default '{}',   -- { "monday": "07:00-23:00", ..., "sunday": null }
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

do $$
declare t text;
begin
  foreach t in array array['product_price_history', 'size_changes', 'stores']
  loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_own') then
      execute format($p$create policy %I on public.%I for all to authenticated
                       using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$,
                     t || '_own', t);
    end if;
  end loop;
end $$;
