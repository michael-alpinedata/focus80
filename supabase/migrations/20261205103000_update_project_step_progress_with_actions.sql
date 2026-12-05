create or replace function public.project_step_progress(target_project_id uuid)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  with weighted_items as (
    select
      case
        when weight > 0 and weight::text not in ('NaN', 'Infinity', '-Infinity') then weight
        else 1::numeric
      end as effective_weight,
      status = 'Terminée' as completed
    from public.project_steps
    where project_id = target_project_id
    union all
    select
      case
        when weight > 0 and weight::text not in ('NaN', 'Infinity', '-Infinity') then weight
        else 1::numeric
      end as effective_weight,
      status = 'Terminée' as completed
    from public.project_actions
    where project_id = target_project_id
      and status in ('Active', 'Terminée')
  )
  select coalesce(
    100 * sum(effective_weight) filter (where completed) / nullif(sum(effective_weight), 0),
    0
  )
  from weighted_items;
$$;

revoke all on function public.project_step_progress(uuid) from public, anon, authenticated;
grant execute on function public.project_step_progress(uuid) to authenticated;
