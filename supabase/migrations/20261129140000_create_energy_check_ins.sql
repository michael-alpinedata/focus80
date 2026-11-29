create table public.energy_check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  energy integer not null check (energy between 1 and 5),
  mental_states text[] not null check (
    cardinality(mental_states) > 0
    and array_position(mental_states, null) is null
    and mental_states <@ array['Serein', 'Motivé', 'Stressé', 'Dispersé', 'Découragé']::text[]
  ),
  created_at timestamptz not null default now()
);

create index energy_check_ins_user_created_idx
  on public.energy_check_ins (user_id, created_at desc);

alter table public.energy_check_ins enable row level security;
revoke all on table public.energy_check_ins from public, anon, authenticated;
grant select on table public.energy_check_ins to authenticated;
grant insert (id, energy, mental_states) on table public.energy_check_ins to authenticated;
grant update (energy, mental_states) on table public.energy_check_ins to authenticated;

create policy "Users can read their own energy check-ins"
  on public.energy_check_ins for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own energy check-ins"
  on public.energy_check_ins for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own energy check-ins"
  on public.energy_check_ins for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
