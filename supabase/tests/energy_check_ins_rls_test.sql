-- Run in CI's Supabase database with the pgTAP runner.
begin;
set local search_path = extensions, public, auth;

select plan(16);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'check-in-owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-check-in-user@example.test');

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

select is(
  (select count(*) from public.energy_check_ins),
  0::bigint,
  'an owner starts with an empty check-in history'
);

insert into public.energy_check_ins (id, energy, mental_states)
values (
  '33333333-3333-3333-3333-333333333331',
  2,
  array['Motivé', 'Stressé']
);
insert into public.energy_check_ins (id, energy, mental_states)
values (
  '33333333-3333-3333-3333-333333333332',
  4,
  array['Serein']
);

select is(
  (select user_id from public.energy_check_ins
    where id = '33333333-3333-3333-3333-333333333331'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'a new check-in is assigned to the authenticated user'
);
select is(
  (select count(*) from public.energy_check_ins
    where created_at::date = current_date),
  2::bigint,
  'two submissions on one date create separate records'
);
select results_eq(
  $$select mental_states from public.energy_check_ins
    where id = '33333333-3333-3333-3333-333333333331'$$,
  $$select array['Motivé', 'Stressé']::text[]$$,
  'a check-in preserves multiple mental-state selections'
);

create temporary table check_in_recorded_time on commit drop as
select created_at from public.energy_check_ins
where id = '33333333-3333-3333-3333-333333333331';

update public.energy_check_ins
set energy = 5, mental_states = array['Serein', 'Motivé']
where id = '33333333-3333-3333-3333-333333333331';

select is(
  (select created_at from public.energy_check_ins
    where id = '33333333-3333-3333-3333-333333333331'),
  (select created_at from check_in_recorded_time),
  'correcting an entry retains its original recorded date and time'
);
select results_eq(
  $$select energy, mental_states from public.energy_check_ins
    where id = '33333333-3333-3333-3333-333333333331'$$,
  $$select 5, array['Serein', 'Motivé']::text[]$$,
  'a correction updates energy and mental states on the same entry'
);
select is(
  (select count(*) from public.energy_check_ins
    where created_at::date = current_date),
  2::bigint,
  'a correction leaves the original record in history'
);

select throws_ok(
  $$insert into public.energy_check_ins (energy, mental_states)
    values (0, array['Serein'])$$,
  '23514',
  null,
  'energy below one is rejected'
);
select throws_ok(
  $$insert into public.energy_check_ins (energy, mental_states)
    values (6, array['Serein'])$$,
  '23514',
  null,
  'energy above five is rejected'
);
select throws_ok(
  $$insert into public.energy_check_ins (energy, mental_states)
    values (3, array[]::text[])$$,
  '23514',
  null,
  'a check-in without mental states is rejected'
);
select throws_ok(
  $$insert into public.energy_check_ins (energy, mental_states)
    values (3, array['Serein', 'Inquiet'])$$,
  '23514',
  null,
  'unknown mental-state values are rejected'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select is_empty(
  $$select id from public.energy_check_ins$$,
  'another user cannot read check-in records'
);
select is_empty(
  $$update public.energy_check_ins set energy = 1 returning id$$,
  'another user cannot modify a check-in record'
);
select throws_ok(
  $$insert into public.energy_check_ins (user_id, energy, mental_states)
    values ('11111111-1111-1111-1111-111111111111', 3, array['Serein'])$$,
  '42501',
  null,
  'a user cannot create a check-in for another user'
);

set local role anon;
select throws_ok(
  $$select * from public.energy_check_ins$$,
  '42501',
  null,
  'unauthenticated users cannot read check-ins'
);
select throws_ok(
  $$insert into public.energy_check_ins (energy, mental_states)
    values (3, array['Serein'])$$,
  '42501',
  null,
  'unauthenticated users cannot create check-ins'
);

select * from finish();
rollback;
