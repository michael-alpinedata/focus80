const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const modulePath = path.resolve('lib/supabase.ts');
const source = readFileSync(modulePath, 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadSupabase(
  env,
  createClient = () => ({ initialized: true }),
  authStorage = { getItem() {}, setItem() {}, removeItem() {} },
  runtimeEnv = undefined,
) {
  const module = { exports: {} };
  const mockRequire = (specifier) => {
    if (specifier === '@supabase/supabase-js') {
      return { createClient };
    }
    if (specifier === './auth-storage') {
      return { authStorage };
    }
    return require(specifier);
  };
  const previousEnv = process.env;
  const previousRuntime = globalThis.__FOCUS80_ENV__;
  process.env = env;
  if (runtimeEnv !== undefined) {
    globalThis.__FOCUS80_ENV__ = runtimeEnv;
  } else {
    delete globalThis.__FOCUS80_ENV__;
  }

  try {
    new Function('require', 'module', 'exports', 'process', outputText)(
      mockRequire,
      module,
      module.exports,
      { env },
    );
  } finally {
    process.env = previousEnv;
    if (previousRuntime !== undefined) {
      globalThis.__FOCUS80_ENV__ = previousRuntime;
    } else {
      delete globalThis.__FOCUS80_ENV__;
    }
  }

  return module.exports;
}

test('startup fails clearly when public Supabase variables are absent', () => {
  assert.throws(
    () => loadSupabase({}),
    (error) => {
      assert.match(error.message, /EXPO_PUBLIC_SUPABASE_URL/);
      assert.match(error.message, /EXPO_PUBLIC_SUPABASE_ANON_KEY/);
      assert.doesNotMatch(error.message, /service_role|secret|password|token/i);
      return true;
    },
  );
});

test('startup fails clearly when public Supabase variables are empty', () => {
  assert.throws(
    () => loadSupabase({
      EXPO_PUBLIC_SUPABASE_URL: '   ',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: '',
    }),
    /EXPO_PUBLIC_SUPABASE_URL.*EXPO_PUBLIC_SUPABASE_ANON_KEY/,
  );
});

test('the public Supabase URL and anon key initialize the client', () => {
  let received;
  const storage = { getItem() {}, setItem() {}, removeItem() {} };
  const exports = loadSupabase(
    {
      EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-development-key',
    },
    (url, key, options) => {
      received = { url, key, options };
      return { initialized: true };
    },
    storage,
  );

  assert.equal(received.url, 'https://example.supabase.co');
  assert.equal(received.key, 'public-development-key');
  assert.deepEqual(received.options.auth, {
    autoRefreshToken: true,
    persistSession: true,
    storage,
    detectSessionInUrl: false,
  });
  assert.deepEqual(exports.supabase, { initialized: true });
});

test('container runtime config overrides build-time env vars safely', () => {
  let received;
  loadSupabase(
    {
      EXPO_PUBLIC_SUPABASE_URL: 'https://dev-baked.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'dev-baked-key',
    },
    (url, key) => {
      received = { url, key };
      return { initialized: true };
    },
    undefined,
    {
      EXPO_PUBLIC_SUPABASE_URL: 'https://prod-runtime.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'prod-runtime-key',
    },
  );

  assert.equal(received.url, 'https://prod-runtime.supabase.co');
  assert.equal(received.key, 'prod-runtime-key');
});
