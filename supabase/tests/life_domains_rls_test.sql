-- Run against the development database with psql or the Supabase SQL Editor.
begin;
set local search_path = extensions, public, auth;

select plan(17);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'domain-owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-domain-user@example.test');

select is(
  (select count(*) from public.life_domains
    where user_id = '11111111-1111-1111-1111-111111111111'),
  4::bigint,
  'new accounts receive the four predefined life domains'
);

select is(
  (select count(distinct name) from public.life_domains
    where user_id = '11111111-1111-1111-1111-111111111111'
      and is_active),
  4::bigint,
  'predefined life domains are active and unique'
);

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

select results_eq(
  $$insert into public.life_domains (name)
    values ('Études')
    returning name$$,
  $$select 'Études'::text$$,
  'a user can create a life domain for themselves'
);

select results_eq(
  $$update public.life_domains
    set name = 'Formation'
    where user_id = '11111111-1111-1111-1111-111111111111'
      and name = 'Études'
    returning id$$,
  $$select id from public.life_domains
    where user_id = '11111111-1111-1111-1111-111111111111'
      and name = 'Études'$$,
  'renaming a life domain preserves its identifier'
);

select results_eq(
  $$update public.life_domains
    set is_active = false
    where user_id = '11111111-1111-1111-1111-111111111111'
      and name = 'Formation'
    returning is_active$$,
  $$select false$$,
  'a user can deactivate their own life domain'
);

select is(
  (select count(*) from public.life_domains
    where user_id = '11111111-1111-1111-1111-111111111111'
      and name = 'Formation' and not is_active),
  1::bigint,
  'deactivated domains remain stored with their current name'
);

select throws_ok(
  $$insert into public.life_domains (name) values (' professionnel ')$$,
  '23505',
  null,
  'case and surrounding-space variants cannot duplicate a domain'
);
select throws_ok(
  $$insert into public.life_domains (name) values ('   ')$$,
  '23514',
  null,
  'a domain name containing only spaces is rejected'
);

select is_empty(
  $$select id from public.life_domains
    where user_id = '22222222-2222-2222-2222-222222222222'$$,
  'a user cannot read another users life domains'
);

select is_empty(
  $$update public.life_domains set name = 'Hijacked'
    where user_id = '22222222-2222-2222-2222-222222222222'
      and name = 'Professionnel'
    returning id$$,
  'a user cannot update another users life domains'
);

set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select is(
  (select count(*) from public.life_domains),
  4::bigint,
  'a second user sees only their own predefined domains'
);
select is_empty(
  $$select id from public.life_domains where name = 'Formation'$$,
  'another user cannot see a custom domain'
);
select is_empty(
  $$update public.life_domains set is_active = false
    where user_id = '11111111-1111-1111-1111-111111111111'
      and name = 'Formation'
    returning id$$,
  'another user cannot deactivate a custom domain'
);

set local role anon;
select throws_ok(
  $$select * from public.life_domains$$,
  '42501',
  null,
  'unauthenticated users cannot read life domains'
);
select throws_ok(
  $$insert into public.life_domains (name) values ('Private')$$,
  '42501',
  null,
  'unauthenticated users cannot create life domains'
);
select throws_ok(
  $$update public.life_domains set is_active = false$$,
  '42501',
  null,
  'unauthenticated users cannot update life domains'
);
select throws_ok(
  $$delete from public.life_domains$$,
  '42501',
  null,
  'users cannot delete life domains and break existing associations'
);

select * from finish();
rollback;
