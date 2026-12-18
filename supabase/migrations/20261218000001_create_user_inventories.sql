-- Migración: Inventario sincronizado por usuario con aislamiento estricto RLS (Protocolo DELTA)

create table if not exists public.user_inventories (
  user_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  constraint user_inventories_snapshot_is_object check (jsonb_typeof(snapshot) = 'object')
);

alter table public.user_inventories enable row level security;
alter table public.user_inventories force row level security;

drop policy if exists "user_inventories_select_own" on public.user_inventories;
create policy "user_inventories_select_own"
  on public.user_inventories
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_inventories_insert_own" on public.user_inventories;
create policy "user_inventories_insert_own"
  on public.user_inventories
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_inventories_update_own" on public.user_inventories;
create policy "user_inventories_update_own"
  on public.user_inventories
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_inventories_delete_own" on public.user_inventories;
create policy "user_inventories_delete_own"
  on public.user_inventories
  for delete
  to authenticated
  using (auth.uid() = user_id);
