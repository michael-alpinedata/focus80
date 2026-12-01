alter table public.project_steps
  add constraint project_steps_id_project_id_key unique (id, project_id);

create table public.project_actions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete restrict,
  step_id uuid not null references public.project_steps (id) on delete restrict,
  title text not null check (btrim(title) <> ''),
  description text not null default '',
  completion_criteria text not null default '',
  estimated_duration_minutes integer check (estimated_duration_minutes > 0),
  weight numeric not null default 1,
  status text not null default 'Active'
    check (status in ('Active', 'Terminée', 'Refusée')),
  rejection_reason text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_actions_step_project_fkey
    foreign key (step_id, project_id)
    references public.project_steps (id, project_id)
    on delete restrict
);

create index project_actions_project_id_idx on public.project_actions (project_id);
create index project_actions_step_id_idx on public.project_actions (step_id);
create unique index project_actions_one_active_per_project_idx
  on public.project_actions (project_id)
  where status = 'Active';

alter table public.project_actions enable row level security;

revoke all on table public.project_actions from public, anon, authenticated;
revoke delete on table public.project_actions from public, anon, authenticated;
grant select, insert, update on table public.project_actions to authenticated;

create policy "Users can read actions in their projects"
  on public.project_actions for select to authenticated
  using (exists (
    select 1
    from public.projects p
    where p.id = project_id
      and p.user_id = (select auth.uid())
  ));

create policy "Users can create actions in their projects"
  on public.project_actions for insert to authenticated
  with check (exists (
    select 1
    from public.projects p
    where p.id = project_id
      and p.user_id = (select auth.uid())
  ));

create policy "Users can update actions in their projects"
  on public.project_actions for update to authenticated
  using (exists (
    select 1
    from public.projects p
    where p.id = project_id
      and p.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1
    from public.projects p
    where p.id = project_id
      and p.user_id = (select auth.uid())
  ));
