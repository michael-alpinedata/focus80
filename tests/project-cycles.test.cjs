const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-cycles.ts'), 'utf8');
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
  loaded.exports.clearProjectCyclesStore();
  return loaded.exports;
}

const projectId = '123e4567-e89b-12d3-a456-426614174010';

test('#31 creates, closes, and renews cycles on continuous projects preserving completed history', async () => {
  const mod = loadModule();
  const c1 = await mod.createProjectCycle({}, projectId, {
    title: 'Cycle d’entraînement 1',
    targetDate: null,
  });
  assert.equal(c1.cycle_number, 1);
  assert.equal(c1.status, 'Actif');
  assert.equal(c1.target_date, null);

  const closed1 = await mod.closeProjectCycle({}, projectId, c1.id);
  assert.equal(closed1.status, 'Terminé');
  assert.ok(closed1.closed_at);

  const c2 = await mod.createProjectCycle({}, projectId, {
    title: 'Cycle d’entraînement 2',
    targetDate: '2026-12-31',
  });
  assert.equal(c2.cycle_number, 2);

  const list = await mod.loadProjectCycles({}, projectId);
  assert.equal(list.length, 2);
  assert.equal(list[0].status, 'Terminé');
  assert.equal(list[1].status, 'Actif');
});
