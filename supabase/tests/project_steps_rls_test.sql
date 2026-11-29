-- Run against the development database with psql or the Supabase SQL Editor.
-- On this workstation, do not use `supabase test db --remote`; use another
-- computer or CI for the pgTAP runner if direct SQL execution is unavailable.
-- The pgtap extension must be enabled in the `extensions` schema.
begin;
set local search_path = extensions, public, auth;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'step-owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-step-user@example.test');

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into public.projects (id, title, type, life_domain_id)
select '33333333-3333-3333-3333-333333333333', 'Roadmap', 'Continu', id from public.life_domains
where user_id = '11111111-1111-1111-1111-111111111111' and name = 'Professionnel';

select is(
  (select count(*) from public.project_steps),
  0::bigint,
  'an owner sees an empty project roadmap'
);

insert into public.project_steps (id, project_id, name)
values ('44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', 'Finished');

insert into public.project_steps (id, project_id, name)
values ('55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', 'Next');

select is(
  (select status from public.project_steps where id = '44444444-4444-4444-4444-444444444444'),
  'À venir',
  'new steps are upcoming by default'
);

update public.project_steps set status = 'En cours' where id = '44444444-4444-4444-4444-444444444444';
update public.project_steps set status = 'Terminée' where id = '44444444-4444-4444-4444-444444444444';
select is(
  (select status from public.project_steps where id = '55555555-5555-5555-5555-555555555555'),
  'En cours',
  'completing the current step advances the next upcoming step'
);

select throws_ok(
  $$select public.reorder_project_steps('33333333-3333-3333-3333-333333333333',
    ARRAY['55555555-5555-5555-5555-555555555555'::uuid, '44444444-4444-4444-4444-444444444444'::uuid])$$,
  'P0001',
  'Completed steps cannot be moved',
  'completed steps cannot be moved behind upcoming steps'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select is_empty(
  $$select id from public.project_steps$$,
  'another user cannot read a projects steps'
);
select is_empty(
  $$update public.project_steps set name = 'Changed' returning id$$,
  'another user cannot update a projects steps'
);

set local role anon;
select throws_ok(
  $$select * from public.project_steps$$,
  '42501',
  null,
  'unauthenticated users cannot read project steps'
);
select throws_ok(
  $$insert into public.project_steps (project_id, name, position)
    values ('00000000-0000-0000-0000-000000000000', 'Floating', 0)$$,
  '42501',
  null,
  'unauthenticated users cannot create project steps'
);

select * from finish();
rollback;
