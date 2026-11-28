const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function loadStorage(platform, secureStore) {
  const file = platform === 'web' ? 'lib/auth-storage.web.ts' : 'lib/auth-storage.ts';
  const platformSource = readFileSync(path.resolve(file), 'utf8');
  const { outputText: platformOutput } = ts.transpileModule(platformSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const module = { exports: {} };
  const mockRequire = (specifier) => {
    if (specifier === 'expo-secure-store') return secureStore;
    return require(specifier);
  };
  new Function('require', 'module', 'exports', platformOutput)(
    mockRequire,
    module,
    module.exports,
  );
  return module.exports.authStorage;
}

test('native auth sessions are stored and deleted with SecureStore', async () => {
  const calls = [];
  const storage = loadStorage('ios', {
    getItemAsync: async (key) => {
      calls.push(['get', key]);
      return 'stored-session';
    },
    setItemAsync: async (key, value) => calls.push(['set', key, value]),
    deleteItemAsync: async (key) => calls.push(['delete', key]),
  });

  assert.equal(await storage.getItem('session'), 'stored-session');
  await storage.setItem('session', 'serialized-session');
  await storage.removeItem('session');
  assert.deepEqual(calls, [
    ['get', 'session'],
    ['set', 'session', 'serialized-session'],
    ['delete', 'session'],
  ]);
});

test('web auth sessions use browser localStorage and never SecureStore', async () => {
  const previousWindow = global.window;
  const values = new Map();
  global.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  };
  const storage = loadStorage('web', {
    getItemAsync: () => assert.fail('web must not use SecureStore'),
    setItemAsync: () => assert.fail('web must not use SecureStore'),
    deleteItemAsync: () => assert.fail('web must not use SecureStore'),
  });

  try {
    assert.equal(await storage.getItem('session'), null);
    await storage.setItem('session', 'browser-session');
    assert.equal(await storage.getItem('session'), 'browser-session');
    await storage.removeItem('session');
    assert.equal(await storage.getItem('session'), null);
  } finally {
    if (previousWindow === undefined) {
      delete global.window;
    } else {
      global.window = previousWindow;
    }
  }
});
