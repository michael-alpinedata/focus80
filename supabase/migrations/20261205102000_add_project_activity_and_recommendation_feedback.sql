alter table public.projects
  add column last_activity_at timestamptz not null default now();

update public.projects p
set last_activity_at = coalesce(
  (
    select max(activity_at)
    from (
      select p.updated_at as activity_at
      union all
      select max(s.updated_at) from public.project_steps s where s.project_id = p.id
      union all
      select max(a.updated_at) from public.project_actions a where a.project_id = p.id
      union all
      select max(ws.updated_at) from public.work_sessions ws where ws.project_id = p.id
      union all
      select max(pi.updated_at) from public.project_ideas pi where pi.project_id = p.id
    ) combined
  ),
  p.created_at
);

create function public.bump_project_last_activity_self()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  if new.last_activity_at is not distinct from old.last_activity_at then
    new.last_activity_at := clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger projects_bump_last_activity_on_update
  before update on public.projects
  for each row execute function public.bump_project_last_activity_self();

create function public.bump_parent_project_last_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_id uuid;
begin
  target_id := case when tg_op = 'DELETE' then old.project_id else new.project_id end;
  if target_id is not null then
    update public.projects
    set last_activity_at = clock_timestamp()
    where id = target_id;
  end if;
  return null;
end;
$$;

create trigger project_steps_bump_last_activity
  after insert or update or delete on public.project_steps
  for each row execute function public.bump_parent_project_last_activity();

create trigger project_actions_bump_last_activity
  after insert or update or delete on public.project_actions
  for each row execute function public.bump_parent_project_last_activity();

create trigger work_sessions_bump_last_activity
  after insert or update or delete on public.work_sessions
  for each row execute function public.bump_parent_project_last_activity();

create trigger project_ideas_bump_last_activity
  after insert or update or delete on public.project_ideas
  for each row execute function public.bump_parent_project_last_activity();

create table public.project_recommendation_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recommended_project_id uuid not null references public.projects (id) on delete cascade,
  chosen_project_id uuid references public.projects (id) on delete set null,
  feedback_type text not null check (feedback_type in ('dismissed', 'chose_alternative')),
  reason text,
  created_at timestamptz not null default now()
);

create index project_rec_feedback_user_created_idx
  on public.project_recommendation_feedback (user_id, created_at desc);
create index project_rec_feedback_recommended_idx
  on public.project_recommendation_feedback (recommended_project_id);

alter table public.project_recommendation_feedback enable row level security;

revoke all on table public.project_recommendation_feedback from public, anon, authenticated;
grant select, insert, update, delete on table public.project_recommendation_feedback to authenticated;

create policy "Users can read their own recommendation feedback"
  on public.project_recommendation_feedback for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own recommendation feedback"
  on public.project_recommendation_feedback for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = recommended_project_id and p.user_id = (select auth.uid())
    )
    and (
      chosen_project_id is null
      or exists (
        select 1 from public.projects p2
        where p2.id = chosen_project_id and p2.user_id = (select auth.uid())
      )
    )
  );

create policy "Users can update their own recommendation feedback"
  on public.project_recommendation_feedback for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own recommendation feedback"
  on public.project_recommendation_feedback for delete to authenticated
  using ((select auth.uid()) = user_id);
