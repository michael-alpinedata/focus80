create table public.work_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete restrict,
  action_id uuid not null references public.project_actions (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  planned_duration_minutes integer not null default 15 check (planned_duration_minutes > 0),
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  remaining_seconds integer not null default 900 check (remaining_seconds >= 0),
  substeps jsonb not null default '[]'::jsonb check (jsonb_typeof(substeps) = 'array'),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paused_at timestamptz,
  completed_at timestamptz
);

create index work_sessions_user_id_idx on public.work_sessions (user_id);
create index work_sessions_project_action_idx on public.work_sessions (project_id, action_id);

alter table public.work_sessions enable row level security;

revoke all on table public.work_sessions from public, anon, authenticated;
grant select, insert, update, delete on table public.work_sessions to authenticated;

create policy "Users can read their own work sessions"
  on public.work_sessions for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can create their own work sessions"
  on public.work_sessions for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can update their own work sessions"
  on public.work_sessions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can delete their own work sessions"
  on public.work_sessions for delete to authenticated
  using ((select auth.uid()) = user_id);
