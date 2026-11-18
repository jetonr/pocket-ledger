-- Pocket Ledger schema. Run once in the Supabase SQL editor (or `supabase db push`).

-- Expenses and income entries, one row each.
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  type         text not null default 'expense' check (type in ('expense', 'income')),
  amount       numeric(12,2) not null check (amount > 0),
  category     text not null,
  note         text not null default '',
  spent_on     date not null default current_date,
  merchant     text,
  vat          numeric(12,2),
  items        jsonb,
  source       text not null default 'manual' check (source in ('manual', 'receipt')),
  receipt_path text,
  created_at   timestamptz not null default now()
);
create index if not exists expenses_user_date on public.expenses (user_id, spent_on desc);

alter table public.expenses enable row level security;
drop policy if exists "Users manage their own expenses" on public.expenses;
create policy "Users manage their own expenses" on public.expenses
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- One settings row per user: currency, planned income, monthly budget per category.
create table if not exists public.settings (
  user_id        uuid primary key default auth.uid() references auth.users on delete cascade,
  currency       text not null default 'EUR',
  monthly_income numeric(12,2) not null default 0,
  budgets        jsonb not null default '{}'::jsonb,
  updated_at     timestamptz not null default now()
);

alter table public.settings enable row level security;
drop policy if exists "Users manage their own settings" on public.settings;
create policy "Users manage their own settings" on public.settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Signed-in users reach these tables through the API; row-level security above limits them to their own rows.
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.settings to authenticated;

-- Private bucket for receipt photos. Files live under <user id>/<file>.jpg.
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "Users read their own receipts" on storage.objects;
create policy "Users read their own receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users upload their own receipts" on storage.objects;
create policy "Users upload their own receipts" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete their own receipts" on storage.objects;
create policy "Users delete their own receipts" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
