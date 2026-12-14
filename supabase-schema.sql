create table if not exists public.play_records (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists play_records_user_id_idx on public.play_records(user_id);
alter table public.play_records enable row level security;
revoke all on public.play_records from anon;
grant select, insert, update, delete on public.play_records to authenticated;

create policy "read own records" on public.play_records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own records" on public.play_records for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "update own records" on public.play_records for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own records" on public.play_records for delete to authenticated
  using ((select auth.uid()) = user_id);
