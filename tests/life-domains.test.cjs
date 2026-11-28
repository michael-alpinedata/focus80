const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/life-domains.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const lifeDomainsModule = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  require,
  lifeDomainsModule,
  lifeDomainsModule.exports,
);
const {
  deactivateLifeDomain,
  loadLifeDomains,
  saveLifeDomain,
  validateLifeDomainName,
} = lifeDomainsModule.exports;

const initialDomains = [
  { id: 'work', name: 'Professionnel', is_active: true },
  { id: 'home', name: 'Maison & Quotidien', is_active: true },
];

function makeClient({ rows = initialDomains, result, error = null } = {}) {
  const calls = [];
  const client = {
    from(table) {
      calls.push(['from', table]);
      return {
        select(columns) {
          calls.push(['select', columns]);
          return {
            order: async (...args) => {
              calls.push(['order', ...args]);
              return { data: rows, error };
            },
          };
        },
        insert(values) {
          calls.push(['insert', values]);
          return {
            select(columns) {
              calls.push(['select', columns]);
              return {
                single: async () => ({ data: result, error }),
              };
            },
          };
        },
        update(values) {
          calls.push(['update', values]);
          return {
            eq(column, value) {
              calls.push(['eq', column, value]);
              return {
                select(columns) {
                  calls.push(['select', columns]);
                  return {
                    single: async () => ({ data: result, error }),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { client, calls };
}

test('validation rejects blank names and duplicate names ignoring case and edge spaces', () => {
  assert.equal(validateLifeDomainName(' \t ', initialDomains), 'Le nom est requis.');
  assert.equal(
    validateLifeDomainName('  professionnel ', initialDomains),
    'Ce nom existe déjà.',
  );
  assert.equal(
    validateLifeDomainName(' professionnel ', initialDomains, 'work'),
    null,
  );
});

test('creating a domain trims its saved name and returns the persisted active domain', async () => {
  const domain = { id: 'study', name: 'Études', is_active: true };
  const { client, calls } = makeClient({ result: domain });
  const saved = await saveLifeDomain(client, '  Études  ', initialDomains);

  assert.deepEqual(saved, domain);
  assert.deepEqual(calls, [
    ['from', 'life_domains'],
    ['insert', { name: 'Études' }],
    ['select', 'id, name, is_active'],
  ]);
});

test('invalid submissions never reach the database', async () => {
  const { client, calls } = makeClient();

  await assert.rejects(saveLifeDomain(client, '  ', initialDomains), {
    message: 'Le nom est requis.',
  });
  await assert.rejects(
    saveLifeDomain(client, 'MAISON & QUOTIDIEN ', initialDomains),
    { message: 'Ce nom existe déjà.' },
  );
  assert.deepEqual(calls, []);
});

test('renaming allows the current name but rejects collisions with another domain', async () => {
  const renamed = { id: 'work', name: 'Professionnel & Création', is_active: true };
  const { client, calls } = makeClient({ result: renamed });

  assert.deepEqual(
    await saveLifeDomain(client, 'Professionnel & Création', initialDomains, 'work'),
    renamed,
  );
  assert.deepEqual(calls[1], ['update', { name: 'Professionnel & Création' }]);

  const before = calls.length;
  await assert.rejects(
    saveLifeDomain(client, ' maison & quotidien', initialDomains, 'work'),
    { message: 'Ce nom existe déjà.' },
  );
  assert.equal(calls.length, before);
});

test('database uniqueness errors are reported as duplicate names', async () => {
  const { client } = makeClient({ error: { code: '23505' } });

  await assert.rejects(saveLifeDomain(client, 'Études', initialDomains), {
    message: 'Ce nom existe déjà.',
  });
});

test('loading is ordered and database errors are shown without provider details', async () => {
  const { client, calls } = makeClient();
  assert.deepEqual(await loadLifeDomains(client), initialDomains);
  assert.deepEqual(calls.at(-1), ['order', 'created_at', { ascending: true }]);

  const failed = makeClient({ error: { message: 'private database details' } });
  await assert.rejects(loadLifeDomains(failed.client), (error) => {
    assert.match(error.message, /Impossible de charger/);
    assert.doesNotMatch(error.message, /private database details/);
    return true;
  });
});

test('deactivation changes status instead of deleting the domain', async () => {
  const deactivated = { id: 'work', name: 'Professionnel', is_active: false };
  const { client, calls } = makeClient({ result: deactivated });

  assert.deepEqual(await deactivateLifeDomain(client, 'work'), deactivated);
  assert.deepEqual(calls, [
    ['from', 'life_domains'],
    ['update', { is_active: false }],
    ['eq', 'id', 'work'],
    ['select', 'id, name, is_active'],
  ]);
});

test('the migration seeds defaults idempotently and protects user-owned records', () => {
  const migration = readFileSync(
    path.resolve('supabase/migrations/20261128120000_create_life_domains.sql'),
    'utf8',
  );
  const rlsTest = readFileSync(
    path.resolve('supabase/tests/life_domains_rls_test.sql'),
    'utf8',
  );

  for (const domain of [
    'Professionnel',
    'Personnel & Famille',
    'Maison & Quotidien',
    'Santé & Bien-être',
  ]) {
    assert.ok(migration.includes(`'${domain}'`));
  }
  assert.match(migration, /on conflict \(user_id, name_key\) do nothing/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /default auth\.uid\(\)/i);
  assert.match(migration, /users can read their own life domains[\s\S]*?auth\.uid\(\)[\s\S]*?user_id/i);
  assert.doesNotMatch(migration, /grant[^;]*delete/i);
  assert.match(rlsTest, /select plan\(17\)/i);
  assert.match(rlsTest, /another user cannot see a custom domain/i);
  assert.match(rlsTest, /users cannot delete life domains/i);
});
