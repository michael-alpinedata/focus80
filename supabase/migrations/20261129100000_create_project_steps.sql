create table public.project_steps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  description text not null default '',
  weight numeric default 1,
  milestone_date date,
  status text not null default 'À venir' check (status in ('Terminée', 'En cours', 'À venir')),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  unique (project_id, position) deferrable initially deferred
);
create index project_steps_project_order_idx on public.project_steps(project_id, position);
alter table public.project_steps enable row level security;
revoke all on public.project_steps from public, anon, authenticated;
grant select, insert, update on public.project_steps to authenticated;
create policy "Users manage steps of their projects" on public.project_steps for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())));

create function public.place_project_step()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 0));
  if tg_op = 'INSERT' then
    select coalesce(max(position) + 1, 0) into new.position from public.project_steps where project_id = new.project_id;
  end if;
  return new;
end;
$$;
create trigger place_project_step_before_insert before insert on public.project_steps
for each row execute function public.place_project_step();

create function public.advance_project_step()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.status = 'En cours' and new.status = 'Terminée' then
    update public.project_steps set status = 'En cours'
    where id = (select id from public.project_steps where project_id = new.project_id and status = 'À venir' order by position limit 1);
  end if;
  return new;
end;
$$;
create trigger advance_project_step_after_update after update of status on public.project_steps
for each row execute function public.advance_project_step();

create function public.reorder_project_steps(target_project_id uuid, ordered_step_ids uuid[])
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(target_project_id::text, 0));
  if not exists (select 1 from public.projects where id = target_project_id and user_id = (select auth.uid())) then
    raise exception 'Project not found';
  end if;
  if cardinality(ordered_step_ids) <> (select count(*) from public.project_steps where project_id = target_project_id)
     or (select count(distinct x) from unnest(ordered_step_ids) x) <> cardinality(ordered_step_ids)
     or exists (select 1 from unnest(ordered_step_ids) x left join public.project_steps s on s.id=x and s.project_id=target_project_id where s.id is null) then
    raise exception 'Invalid step ordering';
  end if;
  if exists (
    select 1 from (
      select id, row_number() over (order by position) as n
      from public.project_steps where project_id=target_project_id and status='Terminée'
    ) done
    where ordered_step_ids[done.n] is distinct from done.id
  ) then
    raise exception 'Completed steps cannot be moved';
  end if;
  set constraints all deferred;
  update public.project_steps s set position=x.n::integer-1
  from unnest(ordered_step_ids) with ordinality x(id,n) where s.id=x.id;
end;
$$;
grant execute on function public.reorder_project_steps(uuid, uuid[]) to authenticated;

create function public.project_step_progress(target_project_id uuid)
returns numeric language sql stable security invoker set search_path = ''
as $$
  with weighted_steps as (
    select
      case
        when weight > 0 and weight::text not in ('NaN', 'Infinity', '-Infinity') then weight
        else 1::numeric
      end as effective_weight,
      status = 'Terminée' as completed
    from public.project_steps
    where project_id = target_project_id
  )
  select coalesce(
    100 * sum(effective_weight) filter (where completed) / nullif(sum(effective_weight), 0),
    0
  )
  from weighted_steps;
$$;
revoke all on function public.project_step_progress(uuid) from public, anon, authenticated;
grant execute on function public.project_step_progress(uuid) to authenticated;
