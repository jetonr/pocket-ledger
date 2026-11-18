-- Pocket Ledger coach: saved coaching reports, spending challenges, coach language.

alter table public.settings add column if not exists coach_language text not null default 'en'
  check (coach_language in ('en', 'sq'));

-- One row per generated coaching report (the app reuses today's instead of asking Gemini again).
create table if not exists public.coach_reports (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  language   text not null default 'en',
  facts      jsonb not null,
  report     jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists coach_reports_user_time on public.coach_reports (user_id, created_at desc);

alter table public.coach_reports enable row level security;
drop policy if exists "Users manage their own coach reports" on public.coach_reports;
create policy "Users manage their own coach reports" on public.coach_reports
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Spending challenges the user accepted, e.g. "Dining out under €20 this week" or "No energy drinks for 7 days".
create table if not exists public.challenges (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  title      text not null,
  detail     text not null default '',
  kind       text not null check (kind in ('category_cap', 'item_avoid')),
  category   text,
  keyword    text,
  cap        numeric(12,2) not null default 0,
  starts_on  date not null default current_date,
  ends_on    date not null,
  status     text not null default 'active' check (status in ('active', 'won', 'lost', 'dropped')),
  created_at timestamptz not null default now()
);
create index if not exists challenges_user on public.challenges (user_id, ends_on desc);

alter table public.challenges enable row level security;
drop policy if exists "Users manage their own challenges" on public.challenges;
create policy "Users manage their own challenges" on public.challenges
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.coach_reports to authenticated;
grant select, insert, update, delete on public.challenges to authenticated;
