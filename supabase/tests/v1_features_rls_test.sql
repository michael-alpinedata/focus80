-- Run against focus80-dev with psql or CI (`npx supabase test db`).
-- Do not run `supabase test db --remote` on a workstation without Docker/pg_prove.
begin;
set local search_path = extensions, public, auth;

select plan(37);

insert into auth.users (id, email) values
  ('aaaaaaaa-1111-4111-8111-111111111111', 'owner-v1@example.test'),
  ('bbbbbbbb-2222-4222-8222-222222222222', 'other-v1@example.test');

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-1111-4111-8111-111111111111';

insert into public.projects (id, title, type, life_domain_id)
select 'cccccccc-1111-4111-8111-111111111111', 'Projet Alpha', 'À finalité', id
from public.life_domains
where user_id = 'aaaaaaaa-1111-4111-8111-111111111111' and name = 'Professionnel';

insert into public.projects (id, title, type, life_domain_id)
select 'cccccccc-2222-4222-8222-222222222222', 'Projet Beta', 'Continu', id
from public.life_domains
where user_id = 'aaaaaaaa-1111-4111-8111-111111111111' and name = 'Santé & Bien-être';

-- Simulate older last_activity_at (#83)
update public.projects
set last_activity_at = '2026-11-01T10:00:00Z'
where id = 'cccccccc-1111-4111-8111-111111111111';

select is(
  (select last_activity_at from public.projects where id = 'cccccccc-1111-4111-8111-111111111111'),
  '2026-11-01T10:00:00Z'::timestamptz,
  'explicit backfill of last_activity_at is preserved (#83)'
);

-- Recommendation feedback must NEVER bump projects.last_activity_at (#83, #84)
insert into public.project_recommendation_feedback (
  id, recommended_project_id, chosen_project_id, feedback_type, reason
) values (
  'dddddddd-1111-4111-8111-111111111111',
  'cccccccc-1111-4111-8111-111111111111',
  'cccccccc-2222-4222-8222-222222222222',
  'chose_alternative',
  'Trop coûteux ce matin'
);

select is(
  (select last_activity_at from public.projects where id = 'cccccccc-1111-4111-8111-111111111111'),
  '2026-11-01T10:00:00Z'::timestamptz,
  'recommendation feedback does not alter last_activity_at (#83)'
);

-- Adding a step DOES bump projects.last_activity_at (#83)
insert into public.project_steps (id, project_id, name, weight, status) values
  ('eeeeeeee-1111-4111-8111-111111111111', 'cccccccc-1111-4111-8111-111111111111', 'Étape 1', 2, 'Terminée'),
  ('eeeeeeee-2222-4222-8222-222222222222', 'cccccccc-1111-4111-8111-111111111111', 'Étape 2', 2, 'En cours');

select ok(
  (select last_activity_at > '2026-11-01T10:00:00Z'::timestamptz
   from public.projects where id = 'cccccccc-1111-4111-8111-111111111111'),
  'step write updates projects.last_activity_at (#83)'
);

-- Weighted progress combines steps and non-refused actions (#52)
insert into public.project_actions (id, project_id, step_id, title, weight, status) values
  ('ffffffff-1111-4111-8111-111111111111', 'cccccccc-1111-4111-8111-111111111111', 'eeeeeeee-1111-4111-8111-111111111111', 'Action faite', 1, 'Terminée'),
  ('ffffffff-2222-4222-8222-222222222222', 'cccccccc-1111-4111-8111-111111111111', 'eeeeeeee-2222-4222-8222-222222222222', 'Action refusée', 10, 'Refusée'),
  ('ffffffff-3333-4333-8333-333333333333', 'cccccccc-1111-4111-8111-111111111111', 'eeeeeeee-2222-4222-8222-222222222222', 'Action en cours', 1, 'Active');

-- Weights: Étape 1 (2, done) + Étape 2 (2, open) + Action faite (1, done) + Action active (1, open) => 3/6 = 50% (Refusée ignored)
select is(
  public.project_step_progress('cccccccc-1111-4111-8111-111111111111'),
  50::numeric,
  'project_step_progress combines steps and non-refused actions (#52)'
);

-- Work sessions (#15, #16)
insert into public.work_sessions (
  id, project_id, action_id, planned_duration_minutes, remaining_seconds, substeps
) values (
  '99999999-1111-4111-8111-111111111111',
  'cccccccc-1111-4111-8111-111111111111',
  'ffffffff-3333-4333-8333-333333333333',
  15,
  900,
  '[{"id":"s1","title":"Ouvrir note","completed":true}]'::jsonb
);
select is(
  (select status from public.work_sessions where id = '99999999-1111-4111-8111-111111111111'),
  'active',
  'work session starts in active state (#15)'
);
select throws_ok(
  $$insert into public.work_sessions (project_id, action_id, planned_duration_minutes)
    values ('cccccccc-1111-4111-8111-111111111111', 'ffffffff-3333-4333-8333-333333333333', 0)$$,
  '23514',
  null,
  'work session rejects non-positive duration (#15)'
);

-- Project ideas (#18, #19, #40)
insert into public.project_ideas (id, project_id, content)
values ('88888888-1111-4111-8111-111111111111', 'cccccccc-1111-4111-8111-111111111111', 'Créer une checklist');
select is(
  (select status from public.project_ideas where id = '88888888-1111-4111-8111-111111111111'),
  'En attente',
  'new project ideas default to En attente (#18)'
);
select throws_ok(
  $$insert into public.project_ideas (project_id, content)
    values ('cccccccc-1111-4111-8111-111111111111', '   ')$$,
  '23514',
  null,
  'blank idea content is rejected (#18)'
);

-- Cycles, rest days, onboarding state, settings & preference proposals (#30, #31, #38, #41)
insert into public.project_cycles (id, project_id, title, cycle_number, target_date)
values ('77777777-1111-4111-8111-111111111111', 'cccccccc-2222-4222-8222-222222222222', 'Cycle 1', 1, '2026-12-31');
insert into public.rest_days (rest_date) values ('2026-12-05');
insert into public.user_onboarding_state (initial_completed, dismissed_tips) values (true, array['home_modes']);
insert into public.user_settings (contextual_notifications_enabled, interaction_preference) values (false, 'Voix');
insert into public.user_preference_proposals (id, setting_key, proposed_value, explanation)
values ('66666666-1111-4111-8111-111111111111', 'interaction_preference', 'Voix', 'Usage vocal fréquent');
insert into public.energy_check_ins (id, energy, mental_states)
values ('55555555-1111-4111-8111-111111111111', 4, array['Motivé']);

select is((select count(*) from public.project_cycles), 1::bigint, 'owner creates project cycle (#31)');
select is((select count(*) from public.rest_days), 1::bigint, 'owner records rest day (#38)');
select is((select initial_completed from public.user_onboarding_state), true, 'owner stores onboarding state (#30)');
select is((select interaction_preference from public.user_settings), 'Voix', 'owner stores settings (#41)');
select is((select status from public.user_preference_proposals where id = '66666666-1111-4111-8111-111111111111'), 'pending', 'preference proposal starts pending (#41)');

-- Cross-user isolation across all new & memory tables
set local request.jwt.claim.sub = 'bbbbbbbb-2222-4222-8222-222222222222';
select is_empty($$select id from public.work_sessions$$, 'other user cannot read work_sessions');
select is_empty($$select id from public.project_ideas$$, 'other user cannot read project_ideas');
select is_empty($$select id from public.project_recommendation_feedback$$, 'other user cannot read recommendation feedback');
select is_empty($$select id from public.rest_days$$, 'other user cannot read rest_days');
select is_empty($$select id from public.project_cycles$$, 'other user cannot read project_cycles');
select is_empty($$select user_id from public.user_onboarding_state$$, 'other user cannot read onboarding state');
select is_empty($$select user_id from public.user_settings$$, 'other user cannot read user_settings');
select is_empty($$select id from public.user_preference_proposals$$, 'other user cannot read user_preference_proposals');
select is_empty($$delete from public.projects where id = 'cccccccc-1111-4111-8111-111111111111' returning id$$, 'other user cannot delete owner project (#26)');
select is_empty($$delete from public.energy_check_ins where id = '55555555-1111-4111-8111-111111111111' returning id$$, 'other user cannot delete owner check-in (#26)');
select is_empty($$delete from public.project_ideas where id = '88888888-1111-4111-8111-111111111111' returning id$$, 'other user cannot delete owner idea (#26)');
select throws_ok(
  $$insert into public.project_ideas (project_id, content) values ('cccccccc-1111-4111-8111-111111111111', 'Hijack')$$,
  '42501',
  null,
  'other user cannot insert idea on someone elses project'
);

-- Owner memory deletion workflow & FK integrity (#26)
set local request.jwt.claim.sub = 'aaaaaaaa-1111-4111-8111-111111111111';
select throws_ok(
  $$delete from public.projects where id = 'cccccccc-1111-4111-8111-111111111111'$$,
  '23503',
  null,
  'on delete restrict prevents dropping project before explicit child cleanup (#26)'
);

select isnt_empty(
  $$delete from public.work_sessions where project_id = 'cccccccc-1111-4111-8111-111111111111' returning id$$,
  'owner deletes project work_sessions (#26)'
);
select isnt_empty(
  $$delete from public.project_actions where project_id = 'cccccccc-1111-4111-8111-111111111111' returning id$$,
  'owner deletes project_actions (#26)'
);
select isnt_empty(
  $$delete from public.project_ideas where project_id = 'cccccccc-1111-4111-8111-111111111111' returning id$$,
  'owner deletes project_ideas (#26)'
);
select isnt_empty(
  $$delete from public.projects where id = 'cccccccc-1111-4111-8111-111111111111' returning id$$,
  'owner deletes project after explicit cleanup (#26)'
);
select is_empty(
  $$select id from public.project_recommendation_feedback where id = 'dddddddd-1111-4111-8111-111111111111'$$,
  'recommendation feedback on deleted project is cleaned up (#26)'
);
select isnt_empty(
  $$delete from public.energy_check_ins where id = '55555555-1111-4111-8111-111111111111' returning id$$,
  'owner deletes energy check-in (#26)'
);

-- Unauthenticated users cannot access new tables
set local role anon;
select throws_ok($$select * from public.work_sessions$$, '42501', null, 'anon cannot read work_sessions');
select throws_ok($$select * from public.project_ideas$$, '42501', null, 'anon cannot read project_ideas');
select throws_ok($$select * from public.project_recommendation_feedback$$, '42501', null, 'anon cannot read recommendation feedback');
select throws_ok($$select * from public.user_settings$$, '42501', null, 'anon cannot read user_settings');
select throws_ok($$delete from public.projects$$, '42501', null, 'anon cannot delete projects (#26)');

select * from finish();
rollback;
