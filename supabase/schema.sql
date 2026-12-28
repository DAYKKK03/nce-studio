create table if not exists public.studio_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.studio_state enable row level security;
revoke all on public.studio_state from anon, public;
grant select, insert, update on public.studio_state to authenticated;
drop policy if exists "own study data" on public.studio_state;
create policy "own study data" on public.studio_state for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
