const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-progress.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => require(specifier),
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

test('#52 returns 0 when empty or nothing completed, and 100 when all applicable steps and actions are completed', () => {
  const mod = loadModule();
  assert.equal(mod.computeCombinedProjectProgress([], []), 0);
  assert.equal(
    mod.computeCombinedProjectProgress(
      [{ status: 'En cours', weight: 2 }],
      [{ status: 'Active', weight: 3 }, { status: 'Refusée', weight: 10 }],
    ),
    0,
  );
  assert.equal(
    mod.computeCombinedProjectProgress(
      [{ status: 'Terminée', weight: 2 }],
      [{ status: 'Terminée', weight: 3 }, { status: 'Refusée', weight: 10 }],
    ),
    100,
  );
});

test('#52 combines completed actions with weighted steps and falls back invalid/missing/zero/negative weights to 1', () => {
  const mod = loadModule();
  // Step 1 (Terminée, w=2) + Step 2 (En cours, w=2) + Action 1 (Terminée, w=null->1) + Action 2 (Active, w=-5->1) + Action 3 (Terminée, w=0->1)
  // Completed = 2 + 1 + 1 = 4; Total = 2 + 2 + 1 + 1 + 1 = 7 -> 4/7 * 100
  const result = mod.computeCombinedProjectProgress(
    [
      { status: 'Terminée', weight: 2 },
      { status: 'En cours', weight: 2 },
    ],
    [
      { status: 'Terminée', weight: null },
      { status: 'Active', weight: -5 },
      { status: 'Terminée', weight: 0 },
      { status: 'Refusée', weight: 50 },
    ],
  );
  assert.ok(Math.abs(result - (400 / 7)) < 1e-6);
});
