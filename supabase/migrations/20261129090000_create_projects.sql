create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  description text not null default '',
  type text not null check (type in ('À finalité', 'Continu')),
  life_domain_id uuid not null references public.life_domains (id) on delete restrict,
  importance text not null default '',
  deadline date,
  status text not null default 'Actif' check (status in ('Actif', 'Terminé')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_id_idx on public.projects (user_id);
alter table public.projects enable row level security;
revoke all on table public.projects from public, anon, authenticated;
grant select, insert, update on table public.projects to authenticated;
create policy "Users can read their own projects" on public.projects for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own projects" on public.projects for insert to authenticated with check ((select auth.uid()) = user_id and exists (select 1 from public.life_domains d where d.id = life_domain_id and d.user_id = (select auth.uid()) and d.is_active));
create policy "Users can update their own projects" on public.projects for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and exists (select 1 from public.life_domains d where d.id = life_domain_id and d.user_id = (select auth.uid())));

create function public.validate_project_domain()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.life_domains d
    where d.id = new.life_domain_id
      and d.user_id = (select auth.uid())
      and (d.is_active or (tg_op = 'UPDATE' and d.id = old.life_domain_id))
  ) then
    raise exception 'A project must use an active life domain';
  end if;
  return new;
end;
$$;
create trigger validate_project_domain_before_write
  before insert or update of life_domain_id on public.projects
  for each row execute function public.validate_project_domain();

-- Project rows keep a stable id across metadata updates. Future project history,
-- steps and actions must reference projects(id) with on delete restrict so
-- editing a project never removes or re-associates existing history.
