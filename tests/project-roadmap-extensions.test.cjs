const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-roadmap-extensions.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  const deps = {
    './project-ideas': { loadProjectIdeas: async () => [] },
    './project-steps': { saveProjectStep: async (_c, input, id) => ({ ...input, id: id ?? 'new-step' }) },
  };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => deps[specifier] ?? require(specifier),
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

const project = {
  id: '123e4567-e89b-12d3-a456-426614174020',
  title: 'Projet test',
  description: 'Desc',
  type: 'À finalité',
  life_domain_id: 'd1',
  importance: 'Important',
  deadline: '2026-12-20',
  status: 'Actif',
  life_domain: { id: 'd1', name: 'Pro', is_active: true },
  last_activity_at: '2026-11-20T10:00:00Z',
};

test('#35 detects long interruption >= 7 days for Actif projects only', () => {
  const mod = loadModule();
  const now = new Date('2026-12-05T10:00:00Z');
  assert.equal(mod.isProjectLongInterruptionEligible(project, now), true);
  assert.equal(
    mod.isProjectLongInterruptionEligible(
      { ...project, last_activity_at: '2026-12-02T10:00:00Z' },
      now,
    ),
    false,
  );
  assert.equal(
    mod.isProjectLongInterruptionEligible({ ...project, status: 'Terminé' }, now),
    false,
  );
});

test('#32 validates dates, detects milestone-after-deadline warning, and preserves Terminée steps', async () => {
  const mod = loadModule();
  assert.equal(
    mod.hasMilestoneAfterDeadline('2026-12-10', ['2026-12-15']),
    true,
  );
  assert.equal(
    mod.hasMilestoneAfterDeadline('2026-12-20', ['2026-12-15', null]),
    false,
  );

  const updates = [];
  const client = {
    from(table) {
      return {
        update(payload) {
          updates.push({ table, payload });
          return {
            eq() {
              return {
                eq: async () => ({ error: null }),
                then: (resolve) => resolve({ error: null }),
              };
            },
          };
        },
      };
    },
  };

  await mod.applyValidatedDeadlines(
    client,
    project,
    [
      { id: 's-done', project_id: project.id, name: 'Done', description: '', milestone_date: '2026-11-01', status: 'Terminée', position: 0 },
      { id: 's-open', project_id: project.id, name: 'Open', description: '', milestone_date: null, status: 'En cours', position: 1 },
    ],
    {
      globalDeadline: '2026-12-25',
      stepMilestones: { 's-done': '2026-12-30', 's-open': '2026-12-18' },
    },
  );
  assert.equal(updates.length, 2);
  assert.deepEqual(updates[0], { table: 'projects', payload: { deadline: '2026-12-25' } });
  assert.deepEqual(updates[1], { table: 'project_steps', payload: { milestone_date: '2026-12-18' } });
});

test('#33 rest reschedule skips undated projects and Terminée steps', async () => {
  const mod = loadModule();
  const res = await mod.requestRestDayReschedule({}, '2026-12-05', [
    {
      project,
      steps: [
        { id: 's1', project_id: project.id, name: 'Fait', description: '', milestone_date: '2026-12-01', status: 'Terminée', position: 0 },
        { id: 's2', project_id: project.id, name: 'En cours', description: '', milestone_date: '2026-12-10', status: 'En cours', position: 1 },
      ],
    },
    {
      project: { ...project, id: 'p-nodate', deadline: null },
      steps: [{ id: 's3', project_id: 'p-nodate', name: 'Open', description: '', milestone_date: null, status: 'En cours', position: 0 }],
    },
  ]);

  assert.equal(res.changes.length, 1);
  assert.equal(res.changes[0].proposed_deadline, '2026-12-21');
  assert.equal(res.changes[0].steps.length, 1);
  assert.equal(res.changes[0].steps[0].proposed_milestone, '2026-12-11');
});

test('#27 confirmProjectClosure sets status Terminé only on explicit confirmation', async () => {
  const mod = loadModule();
  const calls = [];
  const client = {
    from(table) {
      return {
        update(payload) {
          return {
            eq: async (_col, val) => {
              calls.push({ table, payload, val });
              return { error: null };
            },
          };
        },
      };
    },
  };
  const review = await mod.requestProjectClosureReview({}, project, [
    { id: 's1', project_id: project.id, name: 'Done', description: '', milestone_date: null, status: 'Terminée', position: 0 },
  ]);
  assert.equal(review.ready_to_close, true);
  assert.equal(calls.length, 0);

  await mod.confirmProjectClosure(client, project.id);
  assert.deepEqual(calls, [{ table: 'projects', payload: { status: 'Terminé' }, val: project.id }]);
});
