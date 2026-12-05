const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const src = readFileSync(path.resolve('lib/dashboard.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule(projects = [], checkIns = [], completedActions = []) {
  const loaded = { exports: {} };
  const deps = {
    './energy-check-ins': { loadEnergyCheckIns: async () => checkIns },
    './project-progress': { loadCombinedProjectProgress: async () => 80 },
    './project-recommendation': { toLocalDateString: (d) => d.toISOString().slice(0, 10) },
    './projects': { loadProjects: async () => projects },
  };
  new Function('require', 'module', 'exports', outputText)(
    (s) => deps[s] ?? require(s),
    loaded,
    loaded.exports,
  );
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: completedActions, error: null }),
        }),
      }),
    }),
  };
  return { mod: loaded.exports, client };
}

test('#25 computes benevolent dashboard metrics and handles empty history without fabricating insights', async () => {
  const { mod, client } = loadModule([], [], []);
  const emptyMetrics = await mod.loadDashboardMetrics(client);
  assert.equal(emptyMetrics.hasHistory, false);
  assert.equal(emptyMetrics.completedActionsCount, 0);

  const emptyInsights = await mod.requestPeriodicInsights(client, emptyMetrics);
  assert.equal(emptyInsights.trends.length, 0);
  assert.match(emptyInsights.assistant_message, /débute tout juste/i);
});

test('#25 computes completed 80% actions, project progress, and regularity without grades', async () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const { mod, client } = loadModule(
    [{ id: 'p1', title: 'App', status: 'Actif', life_domain: { name: 'Pro' } }],
    [{ id: 'c1', energy: 4, mental_states: ['Motivé'], created_at: '2026-12-05T09:00:00Z' }],
    [{ id: 'a1', project_id: 'p1', title: 'Action 80%', completed_at: '2026-12-04T15:00:00Z' }],
  );

  const metrics = await mod.loadDashboardMetrics(client, now);
  assert.equal(metrics.hasHistory, true);
  assert.equal(metrics.completedActionsCount, 1);
  assert.equal(metrics.activeDaysLast14, 2);
  assert.equal(metrics.projects[0].progressPercent, 80);

  const insights = await mod.requestPeriodicInsights(client, metrics);
  assert.ok(insights.trends.length > 0);
  assert.equal(insights.assistant_message.includes('note'), false);
});
