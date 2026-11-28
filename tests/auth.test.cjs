const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/auth.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const authModule = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  require,
  authModule,
  authModule.exports,
);
const { restoreAuthSession, signIn, signOut, signUp } = authModule.exports;

const session = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  user: { id: 'user-a', email: 'a@example.test' },
};
const profile = { id: 'user-a', created_at: '2026-01-01T00:00:00Z' };

function makeClient(overrides = {}) {
  const calls = [];
  const client = {
    auth: {
      signUp: async (credentials) => {
        calls.push(['signUp', credentials]);
        return { data: { session, user: session.user }, error: null };
      },
      signInWithPassword: async (credentials) => {
        calls.push(['signInWithPassword', credentials]);
        return { data: { session, user: session.user }, error: null };
      },
      getSession: async () => ({
        data: { session },
        error: null,
      }),
      signOut: async (options) => {
        calls.push(['signOut', options]);
        return { error: null };
      },
      ...overrides.auth,
    },
    from: (table) => ({
      upsert: (values, options) => {
        calls.push(['upsert', table, values, options]);
        return {
          select: (columns) => {
            calls.push(['select', columns]);
            return {
              single: async () => ({
                data: profile,
                error: null,
              }),
            };
          },
        };
      },
    }),
  };
  return { client, calls };
}

test('signup creates a profile when Supabase returns a session', async () => {
  const { client, calls } = makeClient();
  const result = await signUp(client, 'a@example.test', 'password');

  assert.equal(result.session, session);
  assert.equal(result.profile, profile);
  assert.equal(result.profileError, null);
  assert.equal(result.confirmationRequired, false);
  assert.deepEqual(calls[0], [
    'signUp',
    { email: 'a@example.test', password: 'password' },
  ]);
  assert.deepEqual(calls[1], [
    'upsert',
    'profiles',
    { id: 'user-a' },
    { onConflict: 'id' },
  ]);
});

test('signup explains that email confirmation is required without a session', async () => {
  const { client } = makeClient({
    auth: {
      signUp: async () => ({ data: { session: null, user: session.user }, error: null }),
    },
  });

  assert.deepEqual(await signUp(client, 'a@example.test', 'password'), {
    session: null,
    profile: null,
    profileError: null,
    confirmationRequired: true,
  });
});

test('sign in and session restoration fetch the authenticated user profile', async () => {
  const { client } = makeClient();
  const loggedIn = await signIn(client, 'a@example.test', 'password');
  const restored = await restoreAuthSession(client);

  assert.deepEqual(loggedIn, { session, profile, profileError: null });
  assert.deepEqual(restored, { session, profile, profileError: null });
});

test('session restoration returns an unauthenticated state when no session exists', async () => {
  const { client } = makeClient({
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  });

  assert.deepEqual(await restoreAuthSession(client), {
    session: null,
    profile: null,
    profileError: null,
  });
});

test('sign out delegates to Supabase so its persisted local session is removed', async () => {
  const { client, calls } = makeClient();
  await signOut(client);

  assert.deepEqual(calls, [['signOut', { scope: 'local' }]]);
});

test('invalid credentials use the same safe message for every account', async () => {
  const { client } = makeClient({
    auth: {
      signInWithPassword: async () => ({
        data: { session: null, user: null },
        error: {
          code: 'invalid_credentials',
          message: 'Sensitive provider detail and email account status',
          status: 400,
        },
      }),
    },
  });

  await assert.rejects(signIn(client, 'unknown@example.test', 'wrong'), (error) => {
    assert.equal(error.message, 'Adresse e-mail ou mot de passe invalide.');
    assert.doesNotMatch(error.message, /provider|Sensitive|account status/i);
    return true;
  });
});

test('network and persistence errors never expose provider details', async () => {
  const { client } = makeClient({
    auth: {
      getSession: async () => ({
        data: { session: null },
        error: new TypeError('fetch failed: private provider diagnostics'),
      }),
    },
  });

  await assert.rejects(restoreAuthSession(client), (error) => {
    assert.match(error.message, /connexion|Internet/i);
    assert.doesNotMatch(error.message, /provider|diagnostics/i);
    return true;
  });
});

test('session storage failures finish restoration with a safe message', async () => {
  const { client } = makeClient({
    auth: {
      getSession: async () => {
        throw new Error('SecureStore failed: private storage diagnostics');
      },
    },
  });

  await assert.rejects(restoreAuthSession(client), (error) => {
    assert.match(error.message, /session.*restaurée/i);
    assert.doesNotMatch(error.message, /SecureStore|diagnostics/i);
    return true;
  });
});

test('profile persistence errors retain the session and return a safe message', async () => {
  const { client } = makeClient();
  client.from = () => ({
    upsert: () => ({
      select: () => ({
        single: async () => ({
          data: null,
          error: { message: 'private database credentials' },
        }),
      }),
    }),
  });

  const result = await signIn(client, 'a@example.test', 'password');
  assert.equal(result.session, session);
  assert.equal(result.profile, null);
  assert.match(result.profileError, /profil|chargé/i);
  assert.doesNotMatch(result.profileError, /credentials|database/i);
});
