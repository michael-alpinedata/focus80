create table public.project_ideas (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete restrict,
  content text not null check (btrim(content) <> ''),
  status text not null default 'En attente'
    check (status in ('En attente', 'Intégrée', 'Mise de côté')),
  integrated_step_id uuid references public.project_steps (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index project_ideas_project_id_idx on public.project_ideas (project_id);
create index project_ideas_project_status_idx on public.project_ideas (project_id, status);

create function public.touch_project_ideas_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_project_ideas_updated_at
  before update on public.project_ideas
  for each row execute function public.touch_project_ideas_updated_at();

alter table public.project_ideas enable row level security;

revoke all on table public.project_ideas from public, anon, authenticated;
grant select, insert, update, delete on table public.project_ideas to authenticated;

create policy "Users can read ideas in their projects"
  on public.project_ideas for select to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

create policy "Users can create ideas in their projects"
  on public.project_ideas for insert to authenticated
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

create policy "Users can update ideas in their projects"
  on public.project_ideas for update to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

create policy "Users can delete ideas in their projects"
  on public.project_ideas for delete to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));
