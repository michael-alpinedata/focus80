const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const migration = readFileSync(
  path.resolve('supabase/migrations/20261127170000_create_profiles.sql'),
  'utf8',
);
const rlsTest = readFileSync(
  path.resolve('supabase/tests/profiles_rls_test.sql'),
  'utf8',
);

test('profiles has no password fields and requires a matching authenticated identity for CRUD', () => {
  assert.match(migration, /id uuid primary key references auth\.users\s*\(id\)/i);
  assert.doesNotMatch(migration, /password|secret|token/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all .* from public, anon, authenticated/i);
  assert.match(migration, /grant select, insert, update, delete .* to authenticated/i);

  for (const [operation, predicate] of [
    ['select', /using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*id\s*\)/i],
    ['insert', /with check\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*id\s*\)/i],
    [
      'update',
      /for update[\s\S]*?using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*id\s*\)[\s\S]*?with check\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*id\s*\)/i,
    ],
    ['delete', /for delete[\s\S]*?using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*id\s*\)/i],
  ]) {
    assert.match(migration, new RegExp(`for ${operation}`, 'i'));
    assert.match(migration, predicate);
  }
});

test('the reproducible pgTAP checks exercise two owners and unauthenticated CRUD', () => {
  assert.match(rlsTest, /select plan\(16\)/i);
  assert.match(rlsTest, /set local role anon/i);
  assert.match(rlsTest, /set local role authenticated/i);
  assert.match(rlsTest, /request\.jwt\.claim\.sub = '11111111-1111-1111-1111-111111111111'/i);
  assert.match(rlsTest, /request\.jwt\.claim\.sub = '22222222-2222-2222-2222-222222222222'/i);
  assert.match(rlsTest, /cannot read another profile/i);
  assert.match(rlsTest, /cannot create a profile for another user/i);
  assert.match(rlsTest, /cannot update another profile/i);
  assert.match(rlsTest, /cannot delete another profile/i);
});
