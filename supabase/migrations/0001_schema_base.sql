-- Dispensa: schema di base (v1). Un solo utente, ma ogni riga personale ha
-- user_id + RLS, così il database resta chiuso a chiunque altro.
-- Da eseguire nel SQL Editor di Supabase, una volta, prima delle altre migrazioni.

create extension if not exists pgcrypto;

-- ───────────────────────── Tabelle condivise (solo lettura per l'app) ─────────────────────────

-- Catene: un negozio = la sua catena (tutti i Rema sono "rema"). Niente prezzi per filiale.
create table public.chains (
  id text primary key,                         -- slug: 'rema', 'kiwi', ...
  name text not null,
  color text not null default '#64748B',       -- colore del marchio per grafici/chip
  loyalty_program text,                        -- 'trumf' | 'ae' | 'coop' | null
  kassal_code text,                            -- codice catena in Kassalapp (es. 'REMA_1000'), se c'è
  sort integer not null default 100
);

create table public.categories (
  id text primary key,                         -- slug: 'carne', 'latticini', ...
  name text not null,
  sort integer not null default 100
);

-- ───────────────────────── Dati personali ─────────────────────────

-- Voce generica: "macinato", "pollo", "riso". È l'unità di confronto tra catene.
create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  category_id text references public.categories on delete set null,
  unit text not null default 'pz' check (unit in ('kg', 'l', 'pz')),  -- unità per il prezzo confrontabile
  search_terms text[] not null default '{}',   -- parole per cercare la voce nell'API prezzi
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- Prodotto concreto (marca, formato, EAN). Più prodotti per la stessa voce:
-- serve per "alternativa più economica" (marche del distributore) e per l'API prezzi.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null references public.items on delete cascade,
  name text not null,
  brand text,
  ean text,
  chain_id text references public.chains,      -- valorizzato se è marca di una catena (es. Prima di Rema)
  is_store_brand boolean not null default false,
  unit_size numeric(10, 3) check (unit_size > 0),  -- es. 0.4 (kg) per un macinato da 400 g
  unit text check (unit in ('kg', 'l', 'pz')),
  external_ref text,                           -- id del prodotto nell'API prezzi
  pinned boolean not null default false,       -- scelto a mano come rappresentante della voce
  created_at timestamptz not null default now()
);
create unique index products_user_ean on public.products (user_id, ean) where ean is not null;

-- Abbinamento riga scontrino → voce/prodotto: confermato una volta, poi ricordato.
-- raw_key = testo della riga normalizzato (vedi src/domain/normalize.ts).
create table public.item_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  chain_id text references public.chains,      -- null = vale per tutte le catene
  raw_key text not null,
  item_id uuid not null references public.items on delete cascade,
  product_id uuid references public.products on delete set null,
  unit_size numeric(10, 3),
  unit text check (unit in ('kg', 'l', 'pz')),
  times_used integer not null default 1,
  updated_at timestamptz not null default now()
);
create unique index item_mappings_key on public.item_mappings (user_id, coalesce(chain_id, ''), raw_key);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  chain_id text not null references public.chains,
  purchased_at timestamptz not null,
  total numeric(10, 2) not null,               -- totale pagato come da scontrino (NOK)
  pant numeric(10, 2) not null default 0,      -- pant restituito (buono vuoti) usato su questo scontrino
  status text not null default 'confirmed' check (status in ('draft', 'confirmed')),
  photo_path text,                             -- percorso nel bucket privato 'receipts'
  ocr_text text,                               -- testo grezzo letto, per rileggere col parser aggiornato
  source text not null default 'scan' check (source in ('scan', 'manual')),
  note text,
  created_at timestamptz not null default now()
);
create index receipts_user_date on public.receipts (user_id, purchased_at desc);

create table public.receipt_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  receipt_id uuid not null references public.receipts on delete cascade,
  position integer not null default 0,
  raw_name text not null,                      -- testo come sullo scontrino
  item_id uuid references public.items on delete set null,
  product_id uuid references public.products on delete set null,
  quantity numeric(10, 3) not null default 1,  -- pezzi, oppure kg/l se venduto a peso
  unit_size numeric(10, 3),                    -- contenuto di un pezzo nell'unità della voce (0.4 kg)
  unit text check (unit in ('kg', 'l', 'pz')),
  line_total numeric(10, 2) not null,          -- pagato per la riga, sconti di riga inclusi
  discount numeric(10, 2) not null default 0,  -- sconto già incluso in line_total (solo informativo)
  is_pant boolean not null default false,      -- deposito vuoti pagato: non è spesa, si toglie
  shared boolean not null default false,       -- riga divisa con coinquilini (vedi line_shares)
  created_at timestamptz not null default now()
);
create index receipt_lines_receipt on public.receipt_lines (receipt_id, position);
create index receipt_lines_item on public.receipt_lines (user_id, item_id);

-- Prezzi osservati. Fonte 'api' = base indicativa; fonte 'receipt' = pagato davvero e vince sempre.
create table public.prices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  chain_id text not null references public.chains,
  item_id uuid not null references public.items on delete cascade,
  product_id uuid references public.products on delete set null,
  price numeric(10, 2) not null,               -- prezzo a scaffale del pezzo/confezione
  price_per_unit numeric(10, 2) not null,      -- NOK per kg / l / pz della voce: il numero da confrontare
  source text not null check (source in ('api', 'receipt')),
  observed_at date not null,
  receipt_line_id uuid references public.receipt_lines on delete cascade,
  ean text,                                    -- EAN del prodotto da cui viene il prezzo API
  external_ref text,
  created_at timestamptz not null default now()
);
create index prices_lookup on public.prices (user_id, item_id, chain_id, observed_at desc);
create unique index prices_one_per_line on public.prices (receipt_line_id) where receipt_line_id is not null;

-- Coinquilini e righe condivise ("chi deve cosa").
create table public.flatmates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  archived boolean not null default false
);

create table public.line_shares (
  receipt_line_id uuid not null references public.receipt_lines on delete cascade,
  flatmate_id uuid not null references public.flatmates on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  share numeric(5, 4) not null check (share > 0 and share <= 1),   -- quota del coinquilino (0.5 = metà)
  settled_at timestamptz,
  primary key (receipt_line_id, flatmate_id)
);

-- Impostazioni: una riga per utente.
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  monthly_budget numeric(10, 2),
  weekly_budget numeric(10, 2),
  second_store_min_saving numeric(10, 2) not null default 30,  -- "vale la pena il secondo negozio?" sotto questa cifra no
  pant_mode text not null default 'subtract' check (pant_mode in ('subtract', 'ignore')),
  updated_at timestamptz not null default now()
);

-- Bonus fedeltà in % per programma (Trumf, Æ, Coop): prezzo reale = prezzo × (1 − %).
create table public.loyalty_settings (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  program text not null,
  percent numeric(5, 2) not null default 0 check (percent >= 0 and percent < 100),
  primary key (user_id, program)
);

-- ───────────────────────── Sicurezza (RLS) ─────────────────────────

alter table public.chains enable row level security;
alter table public.categories enable row level security;
create policy chains_read on public.chains for select to authenticated using (true);
create policy categories_read on public.categories for select to authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['items', 'products', 'item_mappings', 'receipts', 'receipt_lines', 'prices',
                           'flatmates', 'line_shares', 'user_settings', 'loyalty_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
                     using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$,
                   t || '_own', t);
  end loop;
end $$;

-- ───────────────────────── Viste ─────────────────────────

-- Spesa vera per riga: senza pant, al netto del bonus fedeltà della catena.
create view public.v_line_spend with (security_invoker = true) as
select
  l.id as line_id, l.user_id, l.receipt_id, r.chain_id, r.purchased_at,
  l.item_id, i.category_id, l.raw_name, l.quantity, l.unit_size, l.unit,
  l.line_total,
  round(l.line_total * (1 - coalesce(ls.percent, 0) / 100), 2) as real_total,
  l.shared
from public.receipt_lines l
join public.receipts r on r.id = l.receipt_id and r.status = 'confirmed'
left join public.items i on i.id = l.item_id
left join public.chains c on c.id = r.chain_id
left join public.loyalty_settings ls on ls.user_id = l.user_id and ls.program = c.loyalty_program
where not l.is_pant;

-- Prezzo attuale per voce e catena: l'ultimo da scontrino vince; se non c'è, l'ultimo da API.
create view public.v_current_prices with (security_invoker = true) as
select distinct on (p.user_id, p.item_id, p.chain_id)
  p.user_id, p.item_id, p.chain_id, p.product_id, p.price, p.price_per_unit, p.source, p.observed_at
from public.prices p
order by p.user_id, p.item_id, p.chain_id, (p.source = 'receipt') desc, p.observed_at desc, p.created_at desc;

-- ───────────────────────── Foto degli scontrini ─────────────────────────

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- Ogni file sta in una cartella col proprio id utente: <uid>/<receipt_id>.jpg
create policy receipts_photos_own on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
