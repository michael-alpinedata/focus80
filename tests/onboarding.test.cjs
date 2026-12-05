const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/onboarding.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const storage = new Map();
  const loaded = { exports: {} };
  const dependencies = {
    './auth-storage': {
      authStorage: {
        getItem: async (k) => storage.get(k) ?? null,
        setItem: async (k, v) => { storage.set(k, v); },
      },
    },
  };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => dependencies[specifier] ?? require(specifier),
    loaded,
    loaded.exports,
  );
  loaded.exports.clearOnboardingMemoryStore();
  return loaded.exports;
}

test('#30 onboarding appears for 0-project user, defers cleanly, and isolates per user', async () => {
  const mod = loadModule();
  const stateA = await mod.loadOnboardingState({}, 'user-a');
  assert.equal(mod.shouldShowInitialOnboarding(stateA, 0), true);
  assert.equal(mod.shouldShowInitialOnboarding(stateA, 1), false);

  const deferredA = await mod.deferInitialOnboarding({}, 'user-a');
  assert.equal(mod.shouldShowInitialOnboarding(deferredA, 0), false);

  const stateB = await mod.loadOnboardingState({}, 'user-b');
  assert.equal(mod.shouldShowInitialOnboarding(stateB, 0), true);

  const completedB = await mod.markInitialOnboardingCompleted({}, 'user-b');
  assert.equal(mod.shouldShowInitialOnboarding(completedB, 0), false);
});

test('#30 progressive tips are dismissible and persisted per user', async () => {
  const mod = loadModule();
  let stateA = await mod.loadOnboardingState({}, 'user-a');
  assert.equal(mod.isTipVisible(stateA, 'check_in'), true);
  assert.equal(mod.isTipVisible(stateA, 'validation_80'), true);

  stateA = await mod.dismissProgressiveTip({}, 'user-a', 'check_in');
  assert.equal(mod.isTipVisible(stateA, 'check_in'), false);
  assert.equal(mod.isTipVisible(stateA, 'validation_80'), true);

  const stateB = await mod.loadOnboardingState({}, 'user-b');
  assert.equal(mod.isTipVisible(stateB, 'check_in'), true);
});
