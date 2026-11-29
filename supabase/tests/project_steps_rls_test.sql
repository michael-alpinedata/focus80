-- Run against the development database with psql or the Supabase SQL Editor.
-- On this workstation, do not use `supabase test db --remote`; use another
-- computer or CI for the pgTAP runner if direct SQL execution is unavailable.
-- The pgtap extension must be enabled in the `extensions` schema.
begin;
set local search_path = extensions, public, auth;
select plan(14);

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
select is(
  public.project_step_progress('33333333-3333-3333-3333-333333333333'),
  0::numeric,
  'a project with no persisted steps has zero progress'
);

insert into public.project_steps (id, project_id, name)
values ('44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', 'Finished');

insert into public.project_steps (id, project_id, name)
values ('55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', 'Next');

insert into public.projects (id, title, type, life_domain_id)
select '66666666-6666-6666-6666-666666666666', 'Weighted roadmap', 'Continu', id from public.life_domains
where user_id = '11111111-1111-1111-1111-111111111111' and name = 'Professionnel';
insert into public.project_steps (id, project_id, name)
values ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666666', 'Default weight');
insert into public.project_steps (id, project_id, name, weight) values
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666666', 'Null weight', null),
  ('77777777-7777-7777-7777-777777777773', '66666666-6666-6666-6666-666666666666', 'Zero weight', 0),
  ('77777777-7777-7777-7777-777777777774', '66666666-6666-6666-6666-666666666666', 'Negative weight', -2),
  ('77777777-7777-7777-7777-777777777775', '66666666-6666-6666-6666-666666666666', 'NaN weight', 'NaN'),
  ('77777777-7777-7777-7777-777777777776', '66666666-6666-6666-6666-666666666666', 'Infinite weight', 'Infinity'),
  ('77777777-7777-7777-7777-777777777777', '66666666-6666-6666-6666-666666666666', 'Positive incomplete', 3),
  ('77777777-7777-7777-7777-777777777778', '66666666-6666-6666-6666-666666666666', 'Unit incomplete', 1);
select is(
  public.project_step_progress('66666666-6666-6666-6666-666666666666'),
  0::numeric,
  'incomplete steps contribute no completed weight'
);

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

update public.project_steps set status = 'Terminée'
where project_id = '66666666-6666-6666-6666-666666666666'
  and id <> '77777777-7777-7777-7777-777777777777'
  and id <> '77777777-7777-7777-7777-777777777778';
select is(
  public.project_step_progress('66666666-6666-6666-6666-666666666666'),
  60::numeric,
  'completed steps use positive weights and fall back to one for absent, null, zero, negative, and non-finite weights'
);
update public.project_steps set weight = 6 where id = '77777777-7777-7777-7777-777777777777';
select is(
  round(public.project_step_progress('66666666-6666-6666-6666-666666666666'), 4),
  46.1538::numeric,
  'progress reflects a persisted weight change on the next read'
);
update public.project_steps set status = 'Terminée'
where project_id = '66666666-6666-6666-6666-666666666666';
select is(
  public.project_step_progress('66666666-6666-6666-6666-666666666666'),
  100::numeric,
  'all completed steps have one hundred percent progress'
);

select throws_ok(
  $$select public.reorder_project_steps('33333333-3333-3333-3333-333333333333',
    ARRAY['55555555-5555-5555-5555-555555555555'::uuid, '44444444-4444-4444-4444-444444444444'::uuid])$$,
  'P0001',
  'Completed steps cannot be moved',
  'completed steps cannot be moved behind upcoming steps'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select is(
  public.project_step_progress('66666666-6666-6666-6666-666666666666'),
  0::numeric,
  'another user cannot read weighted progress for a project they do not own'
);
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
