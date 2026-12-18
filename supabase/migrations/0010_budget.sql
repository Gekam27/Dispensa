-- Dispensa: Soldi diventa un'app di budgeting completa.
--
-- Cosa aggiunge:
--   * public.money_categories: le tue categorie. Quelle di base (Spesa, Mangiare fuori, ...) vivono nel
--     codice; qui si salvano solo le modifiche (nome, icona, budget, ordine, nascosta) e le categorie nuove
--     che crei tu. Il budget della categoria Spesa resta in user_settings.monthly_budget (lo usano Home e
--     Prezzi): l'app lo legge e lo scrive lì, così il numero è uno solo;
--   * public.recurring_payments: spese ed entrate fisse (affitto, telefono, stipendio...). L'app crea da
--     sola il movimento del mese quando arriva il giorno, una volta sola (payments.dedupe_key 'fissa:<id>:<aaaa-mm>');
--   * payments.kind: 'expense' (spesa, come prima) o 'income' (entrata);
--   * payments.source: anche 'recurring' (creato da una spesa fissa);
--   * payments.category e merchant_rules.category accettano anche le categorie create da te.
--
-- Si esegue nel SQL Editor dopo 0001-0009 e si può rieseguire senza problemi.

-- ───────────────────────── Pagamenti: entrate, fisse, categorie libere ─────────────────────────

alter table public.payments add column if not exists kind text not null default 'expense';
alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check check (kind in ('expense', 'income'));

alter table public.payments drop constraint if exists payments_source_check;
alter table public.payments add constraint payments_source_check check (source in ('auto', 'manual', 'recurring'));

-- Prima solo le 8 categorie di base; ora anche le tue (id corto: lettere minuscole, cifre, - e _).
alter table public.payments drop constraint if exists payments_category_check;
alter table public.payments add constraint payments_category_check check (category is null or category ~ '^[a-z0-9_-]{1,40}$');
alter table public.merchant_rules drop constraint if exists merchant_rules_category_check;
alter table public.merchant_rules add constraint merchant_rules_category_check check (category ~ '^[a-z0-9_-]{1,40}$');

-- ───────────────────────── Categorie ─────────────────────────

create table if not exists public.money_categories (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (id ~ '^[a-z0-9_-]{1,40}$'),
  label text not null check (char_length(label) between 1 and 40),
  icon text not null default '📦' check (char_length(icon) between 1 and 16),
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  -- Budget del mese della categoria (null = nessun limite). Per 'spesa' vale user_settings.monthly_budget.
  budget numeric(10, 2) check (budget is null or (budget >= 0 and budget <= 1000000)),
  position int not null default 100,
  hidden boolean not null default false,
  -- Vero per le categorie create da te (le altre sono modifiche di quelle di base).
  custom boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ───────────────────────── Spese ed entrate fisse ─────────────────────────

create table if not exists public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  amount_nok numeric(10, 2) not null check (amount_nok > 0 and amount_nok <= 50000),
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  category text not null default 'altro' check (category ~ '^[a-z0-9_-]{1,40}$'),
  -- Giorno del mese (31 = l'ultimo giorno nei mesi più corti).
  day_of_month int not null check (day_of_month between 1 and 31),
  -- Primo mese in cui conta (sempre il giorno 1).
  starts_on date not null default date_trunc('month', now())::date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists recurring_payments_user on public.recurring_payments (user_id);

-- ───────────────────────── Sicurezza (come 0008/0009) ─────────────────────────

alter table public.money_categories enable row level security;
alter table public.recurring_payments enable row level security;

drop policy if exists money_categories_own on public.money_categories;
create policy money_categories_own on public.money_categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists recurring_payments_own on public.recurring_payments;
create policy recurring_payments_own on public.recurring_payments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists money_categories_solo_proprietario on public.money_categories;
create policy money_categories_solo_proprietario on public.money_categories as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
drop policy if exists recurring_payments_solo_proprietario on public.recurring_payments;
create policy recurring_payments_solo_proprietario on public.recurring_payments as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

revoke all on public.money_categories, public.recurring_payments from public, anon;
grant select, insert, update, delete on public.money_categories, public.recurring_payments to authenticated;
grant all on public.money_categories, public.recurring_payments to service_role;
