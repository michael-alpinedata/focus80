grant delete on table public.projects to authenticated;
create policy "Users can delete their own projects"
  on public.projects for delete to authenticated
  using ((select auth.uid()) = user_id);

grant delete on table public.project_steps to authenticated;
create policy "Users can delete steps in their projects"
  on public.project_steps for delete to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

grant delete on table public.project_actions to authenticated;
create policy "Users can delete actions in their projects"
  on public.project_actions for delete to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and p.user_id = (select auth.uid())
  ));

grant delete on table public.energy_check_ins to authenticated;
create policy "Users can delete their own check-ins"
  on public.energy_check_ins for delete to authenticated
  using ((select auth.uid()) = user_id);
