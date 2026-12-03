const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const source = readFileSync(path.resolve('lib/project-steps.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
const { validateStep, saveProjectStep, reorderProjectSteps, loadProjectProgress } = loaded.exports;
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
  assert.match(validateStep({ ...step, milestone_date: '2027-02-30' }), /AAAA-MM-JJ/i);
  assert.match(validateStep({ ...step, status: 'Retard' }), /statut/i);
  assert.match(validateStep({ ...step, weight: 0 }), /poids/i);
  assert.match(validateStep({ ...step, weight: Number.POSITIVE_INFINITY }), /poids/i);
});

test('step creation normalizes optional fields and scopes updates to the project', async () => {
  const created = client({ id: 's1', ...step, name: 'Plan' });
  await saveProjectStep(created.client, { ...step, name: ' Plan ', milestone_date: '' });
  assert.deepEqual(created.calls[1][1], { ...step, name: 'Plan', milestone_date: null });
  const weighted = client({ id: 's2', ...step, weight: 2 });
  await saveProjectStep(weighted.client, { ...step, weight: 2 });
  assert.equal(weighted.calls[1][1].weight, 2);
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

test('project progress reads only the overall value from the persisted-step RPC', async () => {
  const calls = [];
  const progressClient = {
    from: () => { throw new Error('progress must not read raw step weights'); },
    rpc: async (...args) => { calls.push(args); return { data: 62.5, error: null }; },
  };
  assert.equal(await loadProjectProgress(progressClient, 'p1'), 62.5);
  assert.deepEqual(calls, [['project_step_progress', { target_project_id: 'p1' }]]);
  await assert.rejects(loadProjectProgress({ ...progressClient, rpc: async () => ({ data: null, error: { message: 'failed' } }) }, 'p1'), /progression/i);
});

test('step migration enforces ownership, status, contiguous ordering RPC and completion advancement', () => {
  const stepsMigration = readFileSync(path.resolve('supabase/migrations/20261129100000_create_project_steps.sql'), 'utf8');
  assert.match(stepsMigration, /enable row level security/i);
  assert.match(stepsMigration, /references public\.projects\(id\) on delete cascade/i);
  assert.match(stepsMigration, /users manage steps of their projects[\s\S]*auth\.uid\(\)/i);
  assert.match(stepsMigration, /unique \(project_id, position\) deferrable initially deferred/i);
  assert.match(stepsMigration, /reorder_project_steps/);
  assert.match(stepsMigration, /where ordered_step_ids\[done\.n\] is distinct from done\.id/i);
  assert.match(stepsMigration, /status = 'En cours'[\s\S]*order by position limit 1/i);
  assert.doesNotMatch(stepsMigration, /weight numeric|project_step_progress/i);

  const progressMigration = readFileSync(path.resolve('supabase/migrations/20261129130000_add_step_weighted_progress.sql'), 'utf8');
  assert.match(progressMigration, /add column weight numeric default 1/i);
  assert.match(progressMigration, /project_step_progress\(target_project_id uuid\)[\s\S]*security invoker/i);
  assert.match(progressMigration, /weight::text not in \('NaN', 'Infinity', '-Infinity'\)/i);
  assert.match(progressMigration, /grant execute on function public\.project_step_progress\(uuid\) to authenticated/i);
});
