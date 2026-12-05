create table public.rest_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rest_date date not null,
  accepted_at timestamptz not null default now(),
  constraint rest_days_user_date_unique unique (user_id, rest_date)
);

alter table public.rest_days enable row level security;
revoke all on table public.rest_days from public, anon, authenticated;
grant select, insert, update, delete on table public.rest_days to authenticated;

create policy "Users can read their own rest days"
  on public.rest_days for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own rest days"
  on public.rest_days for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own rest days"
  on public.rest_days for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own rest days"
  on public.rest_days for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.project_cycles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  cycle_number integer not null check (cycle_number > 0),
  target_date date,
  status text not null default 'Actif' check (status in ('Actif', 'Terminé')),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint project_cycles_project_number_unique unique (project_id, cycle_number)
);

create index project_cycles_project_id_idx on public.project_cycles (project_id);

alter table public.project_cycles enable row level security;
revoke all on table public.project_cycles from public, anon, authenticated;
grant select, insert, update, delete on table public.project_cycles to authenticated;

create policy "Users can read cycles of their projects"
  on public.project_cycles for select to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));
create policy "Users can create cycles in their projects"
  on public.project_cycles for insert to authenticated
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));
create policy "Users can update cycles in their projects"
  on public.project_cycles for update to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));
create policy "Users can delete cycles in their projects"
  on public.project_cycles for delete to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

create table public.user_onboarding_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  initial_completed boolean not null default false,
  initial_deferred boolean not null default false,
  dismissed_tips text[] not null default array[]::text[],
  updated_at timestamptz not null default now()
);

alter table public.user_onboarding_state enable row level security;
revoke all on table public.user_onboarding_state from public, anon, authenticated;
grant select, insert, update, delete on table public.user_onboarding_state to authenticated;

create policy "Users can read their own onboarding state"
  on public.user_onboarding_state for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert their own onboarding state"
  on public.user_onboarding_state for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own onboarding state"
  on public.user_onboarding_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own onboarding state"
  on public.user_onboarding_state for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  contextual_notifications_enabled boolean not null default true,
  interaction_preference text not null default 'Texte' check (interaction_preference in ('Texte', 'Voix')),
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;
revoke all on table public.user_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;

create policy "Users can read their own settings"
  on public.user_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert their own settings"
  on public.user_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own settings"
  on public.user_settings for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own settings"
  on public.user_settings for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.user_preference_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  setting_key text not null check (setting_key in ('contextual_notifications_enabled', 'interaction_preference')),
  proposed_value text not null,
  explanation text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now()
);

create index user_preference_proposals_user_idx on public.user_preference_proposals (user_id, created_at desc);

alter table public.user_preference_proposals enable row level security;
revoke all on table public.user_preference_proposals from public, anon, authenticated;
grant select, insert, update, delete on table public.user_preference_proposals to authenticated;

create policy "Users can read their own preference proposals"
  on public.user_preference_proposals for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert their own preference proposals"
  on public.user_preference_proposals for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own preference proposals"
  on public.user_preference_proposals for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own preference proposals"
  on public.user_preference_proposals for delete to authenticated
  using ((select auth.uid()) = user_id);
