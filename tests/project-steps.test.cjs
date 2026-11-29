const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const source = readFileSync(path.resolve('lib/project-steps.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
const { validateStep, saveProjectStep, reorderProjectSteps } = loaded.exports;
const step = { project_id: 'p1', name: 'Plan', description: '', milestone_date: null, status: 'À venir' };

function client(result, error = null) {
  const calls = [];
  const query = {
    insert: value => { calls.push(['insert', value]); return query; },
    update: value => { calls.push(['update', value]); return query; },
    eq: (...args) => { calls.push(['eq', ...args]); return query; },
    select: value => { calls.push(['select', value]); return query; },
    single: async () => ({ data: result, error }),
    order: async () => ({ data: result, error }),
  };
  return { calls, client: { from: table => { calls.push(['from', table]); return query; }, rpc: async (...args) => { calls.push(['rpc', ...args]); return { error }; } } };
}

test('step validation requires a name and permits an empty optional milestone', () => {
  assert.equal(validateStep(step), null);
  assert.match(validateStep({ ...step, name: '  ' }), /nom/i);
  assert.match(validateStep({ ...step, milestone_date: 'tomorrow' }), /AAAA-MM-JJ/i);
  assert.match(validateStep({ ...step, status: 'Retard' }), /statut/i);
});

test('step creation normalizes optional fields and scopes updates to the project', async () => {
  const created = client({ id: 's1', ...step, name: 'Plan' });
  await saveProjectStep(created.client, { ...step, name: ' Plan ', milestone_date: '' });
  assert.deepEqual(created.calls[1][1], { ...step, name: 'Plan', milestone_date: null });
  const updated = client({ id: 's1', ...step });
  await saveProjectStep(updated.client, step, 's1');
  assert.ok(updated.calls.some(call => call[0] === 'eq' && call[1] === 'project_id' && call[2] === 'p1'));
});

test('step ordering delegates the atomic reorder to a scoped database function', async () => {
  const result = client(null);
  await reorderProjectSteps(result.client, 'p1', ['s1', 's2']);
  assert.deepEqual(result.calls[0], ['rpc', 'reorder_project_steps', { target_project_id: 'p1', ordered_step_ids: ['s1', 's2'] }]);
  await assert.rejects(reorderProjectSteps(client(null, { message: 'secret' }).client, 'p1', []), /réordonner/);
});

test('step migration enforces ownership, status, contiguous ordering RPC and completion advancement', () => {
  const sql = readFileSync(path.resolve('supabase/migrations/20261129100000_create_project_steps.sql'), 'utf8');
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /references public\.projects\(id\) on delete cascade/i);
  assert.match(sql, /users manage steps of their projects[\s\S]*auth\.uid\(\)/i);
  assert.match(sql, /unique \(project_id, position\) deferrable initially deferred/i);
  assert.match(sql, /reorder_project_steps/);
  assert.match(sql, /where ordered_step_ids\[done\.n\] is distinct from done\.id/i);
  assert.match(sql, /status = 'En cours'[\s\S]*order by position limit 1/i);
});
