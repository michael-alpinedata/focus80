-- Run against the development database with psql or the Supabase SQL Editor.
-- Do not use `supabase test db --remote` on this workstation.
-- The pgtap extension must be enabled in the `extensions` schema.
begin;
set local search_path = extensions, public, auth;

select plan(38);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'action-owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-action-user@example.test');

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into public.projects (id, title, type, life_domain_id)
select '33333333-3333-3333-3333-333333333333', 'Owner project', 'Continu', id
from public.life_domains
where user_id = '11111111-1111-1111-1111-111111111111'
  and name = 'Professionnel';
insert into public.project_steps (id, project_id, name) values
  ('44444444-4444-4444-4444-444444444441', '33333333-3333-3333-3333-333333333333', 'First step'),
  ('44444444-4444-4444-4444-444444444442', '33333333-3333-3333-3333-333333333333', 'Second step');

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into public.projects (id, title, type, life_domain_id)
select '55555555-5555-5555-5555-555555555555', 'Other project', 'Continu', id
from public.life_domains
where user_id = '22222222-2222-2222-2222-222222222222'
  and name = 'Professionnel';
insert into public.project_steps (id, project_id, name)
values ('66666666-6666-6666-6666-666666666666', '55555555-5555-5555-5555-555555555555', 'Other step');

set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.project_actions (id, project_id, step_id, title)
values (
  '77777777-7777-7777-7777-777777777771',
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444441',
  'Finish a draft'
);

select is(
  (select status from public.project_actions where id = '77777777-7777-7777-7777-777777777771'),
  'Active',
  'new actions are active by default'
);
select is(
  (select weight from public.project_actions where id = '77777777-7777-7777-7777-777777777771'),
  1::numeric,
  'action weight defaults to one'
);
select is(
  (select description from public.project_actions where id = '77777777-7777-7777-7777-777777777771'),
  '',
  'description defaults to an empty string'
);
select is(
  (select completion_criteria from public.project_actions where id = '77777777-7777-7777-7777-777777777771'),
  '',
  'completion criteria default to an empty string'
);
select is(
  (select estimated_duration_minutes from public.project_actions where id = '77777777-7777-7777-7777-777777777771'),
  null,
  'estimated duration is optional'
);
select is(
  (select pg_typeof(completed_at)::text from public.project_actions limit 1),
  'timestamp with time zone',
  'completion time is stored as timestamptz'
);

update public.project_actions
set status = 'Terminée', completed_at = '2026-12-01T10:00:00Z'
where id = '77777777-7777-7777-7777-777777777771';
select results_eq(
  $$select status, completed_at from public.project_actions
    where id = '77777777-7777-7777-7777-777777777771'$$,
  $$select 'Terminée'::text, '2026-12-01T10:00:00Z'::timestamptz$$,
  'completed actions retain the exact status and completion timestamp'
);

insert into public.project_actions (id, project_id, step_id, title, estimated_duration_minutes)
values (
  '77777777-7777-7777-7777-777777777772',
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444442',
  'Review the draft',
  25
);
select is(
  (select estimated_duration_minutes from public.project_actions where id = '77777777-7777-7777-7777-777777777772'),
  25,
  'a positive estimated duration is stored in minutes'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Another active action')$$,
  '23505',
  null,
  'a project cannot have two Active actions'
);

update public.project_actions
set status = 'Refusée', rejection_reason = 'Not useful now'
where id = '77777777-7777-7777-7777-777777777772';
select results_eq(
  $$select status, rejection_reason from public.project_actions
    where id = '77777777-7777-7777-7777-777777777772'$$,
  $$select 'Refusée'::text, 'Not useful now'::text$$,
  'refused actions retain their status and optional reason'
);
insert into public.project_actions (project_id, step_id, title)
values (
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444442',
  'Continue the project'
);

select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, status)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Invalid status', 'Terminee')$$,
  '23514',
  null,
  'unaccented status variants are rejected'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, status)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Invalid status', 'En cours')$$,
  '23514',
  null,
  'statuses outside the exact three-value set are rejected'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', '   ')$$,
  '23514',
  null,
  'titles containing only whitespace are rejected'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', null)$$,
  '23502',
  null,
  'titles are required'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, estimated_duration_minutes)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Zero duration', 0)$$,
  '23514',
  null,
  'zero duration is rejected'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, estimated_duration_minutes)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Negative duration', -1)$$,
  '23514',
  null,
  'negative duration is rejected'
);
reset role;
select throws_ok(
  $$insert into public.project_actions (step_id, title)
    values ('44444444-4444-4444-4444-444444444441', 'Missing project')$$,
  '23502',
  null,
  'project id is required'
);
set local role authenticated;
select throws_ok(
  $$insert into public.project_actions (project_id, title)
    values ('33333333-3333-3333-3333-333333333333', 'Missing step')$$,
  '23502',
  null,
  'step id is required'
);
reset role;
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('00000000-0000-0000-0000-000000000000',
      '44444444-4444-4444-4444-444444444441', 'Unknown project')$$,
  '23503',
  null,
  'project id must reference an existing project'
);
set local role authenticated;
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, status)
    values ('33333333-3333-3333-3333-333333333333',
      '00000000-0000-0000-0000-000000000000', 'Unknown step', 'Terminée')$$,
  '23503',
  null,
  'step id must reference an existing step'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title, status)
    values ('33333333-3333-3333-3333-333333333333',
      '66666666-6666-6666-6666-666666666666', 'Mismatched project and step', 'Terminée')$$,
  '23503',
  null,
  'an action cannot reference a step from another project'
);

select is(
  (select count(*) from public.project_actions),
  3::bigint,
  'an owner can read all actions in their project'
);
insert into public.project_actions (
  id, project_id, step_id, title, status, rejection_reason
)
values (
  '77777777-7777-7777-7777-777777777774',
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444442',
  'A smaller refused proposal',
  'Refusée',
  null
);
select results_eq(
  $$select status, rejection_reason, completed_at, weight from public.project_actions
    where id = '77777777-7777-7777-7777-777777777774'$$,
  $$select 'Refusée'::text, null::text, null::timestamptz, 1::numeric$$,
  'a refusal can be inserted without a reason, remains incomplete, and uses the default weight'
);
select is(
  (select count(*) from public.project_actions where status = 'Refusée'),
  2::bigint,
  'repeated refusals preserve the existing refusal history'
);
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into public.project_actions (id, project_id, step_id, title)
values (
  '77777777-7777-7777-7777-777777777773',
  '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666',
  'Other users action'
);
select is(
  (select count(*) from public.project_actions),
  1::bigint,
  'another user sees only actions in their own project'
);
select is_empty(
  $$select id from public.project_actions
    where id = '77777777-7777-7777-7777-777777777771'$$,
  'another user cannot read an action in someone elses project'
);
select is_empty(
  $$update public.project_actions set title = 'Changed'
    where id = '77777777-7777-7777-7777-777777777771' returning id$$,
  'another user cannot update an action in someone elses project'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Foreign project action')$$,
  '42501',
  null,
  'a user cannot create an action in another users project'
);
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('55555555-5555-5555-5555-555555555555',
      '66666666-6666-6666-6666-666666666666', 'Foreign project action')$$,
  '42501',
  null,
  'the owner cannot create an action in another users project'
);
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select is_empty(
  $$delete from public.project_actions
    where id = '77777777-7777-7777-7777-777777777771' returning id$$,
  'another user cannot delete an action in someone elses project'
);
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select isnt_empty(
  $$delete from public.project_actions
    where id = '77777777-7777-7777-7777-777777777772' returning id$$,
  'owner can delete an action in their own project per memory control (#26)'
);

select ok(
  not exists (
    select 1
    from pg_class c
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) privilege
    where c.oid = 'public.project_actions'::regclass
      and privilege.grantee = 0
      and privilege.privilege_type = 'DELETE'
  ),
  'PUBLIC has no DELETE grant'
);
select ok(
  not has_table_privilege('anon', 'public.project_actions', 'DELETE'),
  'anon has no DELETE grant'
);
select ok(
  has_table_privilege('authenticated', 'public.project_actions', 'DELETE'),
  'authenticated has DELETE grant scoped by RLS (#26)'
);
select is(
  (select count(*) from pg_policy
    where polrelid = 'public.project_actions'::regclass and polcmd = 'd'),
  1::bigint,
  'the table has a strict owner-only DELETE policy (#26)'
);

set local role anon;
select throws_ok(
  $$select * from public.project_actions$$,
  '42501',
  null,
  'unauthenticated users cannot read actions'
);
select throws_ok(
  $$insert into public.project_actions (project_id, step_id, title)
    values ('33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444441', 'Unauthenticated action')$$,
  '42501',
  null,
  'unauthenticated users cannot create actions'
);
select throws_ok(
  $$delete from public.project_actions$$,
  '42501',
  null,
  'users cannot delete project actions'
);

select * from finish();
rollback;
