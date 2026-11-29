-- Run against the development database with psql or the Supabase SQL Editor.
begin;
set local search_path = extensions, public, auth;

select plan(16);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'profile-owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-user@example.test');

select is(
  (select count(*) from public.profiles),
  2::bigint,
  'new accounts receive a profile even before email confirmation'
);

set local role anon;
select throws_ok(
  $$select * from public.profiles$$,
  '42501',
  null,
  'unauthenticated users cannot read profiles'
);
select throws_ok(
  $$insert into public.profiles (id) values ('11111111-1111-1111-1111-111111111111')$$,
  '42501',
  null,
  'unauthenticated users cannot create profiles'
);
select throws_ok(
  $$update public.profiles set created_at = now()$$,
  '42501',
  null,
  'unauthenticated users cannot update profiles'
);
select throws_ok(
  $$delete from public.profiles$$,
  '42501',
  null,
  'unauthenticated users cannot delete profiles'
);

reset role;
delete from public.profiles;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select results_eq(
  $$insert into public.profiles (id, created_at)
    values ('22222222-2222-2222-2222-222222222222', '2021-01-01T00:00:00Z')
    returning id$$,
  $$select '22222222-2222-2222-2222-222222222222'::uuid$$,
  'a user can create their own profile'
);
select results_eq(
  $$select id from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'$$,
  $$select '22222222-2222-2222-2222-222222222222'::uuid$$,
  'a user can read their own profile'
);

set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select results_eq(
  $$insert into public.profiles (id)
    values ('11111111-1111-1111-1111-111111111111')
    returning id$$,
  $$select '11111111-1111-1111-1111-111111111111'::uuid$$,
  'the second user can create their own profile'
);
select results_eq(
  $$update public.profiles set created_at = '2020-01-01T00:00:00Z'
    where id = '11111111-1111-1111-1111-111111111111'
    returning created_at$$,
  $$select '2020-01-01T00:00:00Z'::timestamptz$$,
  'a user can update their own profile'
);
select throws_ok(
  $$insert into public.profiles (id)
    values ('22222222-2222-2222-2222-222222222222')$$,
  '42501',
  null,
  'a user cannot create a profile for another user'
);
select is_empty(
  $$select id from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'$$,
  'a user cannot read another profile'
);
select is_empty(
  $$update public.profiles set created_at = '2000-01-01T00:00:00Z'
    where id = '22222222-2222-2222-2222-222222222222'
    returning id$$,
  'a user cannot update another profile'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select results_eq(
  $$select created_at from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'$$,
  $$select '2021-01-01T00:00:00Z'::timestamptz$$,
  'the denied update leaves the other profile intact'
);

set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select is_empty(
  $$delete from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'
    returning id$$,
  'a user cannot delete another profile'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select results_eq(
  $$select id from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'$$,
  $$select '22222222-2222-2222-2222-222222222222'::uuid$$,
  'the denied delete leaves the other profile intact'
);

set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select results_eq(
  $$delete from public.profiles
    where id = '11111111-1111-1111-1111-111111111111'
    returning id$$,
  $$select '11111111-1111-1111-1111-111111111111'::uuid$$,
  'a user can delete their own profile'
);

select * from finish();
rollback;
