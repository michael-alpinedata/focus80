const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-roadmap-ai.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  () => ({}),
  loaded,
  loaded.exports,
);
const { requestRoadmapProposal } = loaded.exports;

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const response = {
  operation: 'roadmap_proposal',
  result: {
    assistant_message: 'Voici une progression à examiner.',
    proposal: {
      steps: [
        { name: 'Préparer', description: '', milestone_date: null },
        { name: 'Réaliser', description: 'Un premier essai.', milestone_date: '2027-01-31' },
      ],
    },
  },
};

test('roadmap proposal calls its fixed route with only the documented input fields', async () => {
  const calls = [];
  const history = [
    { role: 'assistant', content: 'Quel résultat visez-vous ?' },
    { role: 'user', content: 'Terminer une première version.' },
  ];
  const result = await requestRoadmapProposal({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: response, error: null };
      },
    },
  }, projectId, '  Propose un parcours.  ', history);

  assert.deepEqual(result, response.result);
  assert.deepEqual(calls, [[
    'ai-gateway/roadmap-proposal',
    {
      body: {
        input: {
          project_id: projectId,
          message: 'Propose un parcours.',
          history,
        },
      },
    },
  ]]);
  const body = calls[0][1].body;
  for (const field of ['operation', 'prompt', 'model', 'provider', 'budget']) {
    assert.equal(Object.hasOwn(body, field), false);
    assert.equal(Object.hasOwn(body.input, field), false);
  }
});

test('roadmap client rejects invalid provider shape and forbidden proposal fields', async () => {
  for (const invalid of [
    { ...response, operation: 'project_intake' },
    { ...response, extra: true },
    {
      operation: 'roadmap_proposal',
      result: {
        ...response.result,
        proposal: {
          steps: [{ name: 'Étape', description: '', milestone_date: null, weight: 1 }],
        },
      },
    },
    {
      operation: 'roadmap_proposal',
      result: {
        ...response.result,
        proposal: {
          steps: [{ name: 'Étape', description: '', milestone_date: '2027-02-30' }],
        },
      },
    },
  ]) {
    await assert.rejects(
      requestRoadmapProposal({
        functions: { invoke: async () => ({ data: invalid, error: null }) },
      }, projectId, 'Propose un parcours.'),
      /indisponible/,
    );
  }
});

test('roadmap client validates message limits and bounds the sent history', async () => {
  let calls = 0;
  let sentHistory;
  const client = {
    functions: {
      invoke: async (_route, options) => {
        calls += 1;
        const history = options.body.input.history;
        sentHistory = history;
        assert.ok(history.length <= 8);
        assert.ok(history.reduce((total, item) => total + item.content.length, 0) <= 5_000);
        return { data: response, error: null };
      },
    },
  };
  await assert.rejects(
    requestRoadmapProposal(client, projectId, ' '.repeat(2)),
    /1 à 4 000 caractères/,
  );
  await assert.rejects(
    requestRoadmapProposal(client, projectId, 'x'.repeat(4_001)),
    /1 à 4 000 caractères/,
  );
  assert.equal(calls, 0);

  await requestRoadmapProposal(
    client,
    projectId,
    'Propose un parcours.',
    Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: String(index).padEnd(1_200, 'x'),
    })),
  );
  assert.equal(calls, 1);
  await requestRoadmapProposal(
    client,
    projectId,
    'Propose un parcours.',
    [{ role: 'user', content: 'Contexte.', operation: 'forbidden' }],
  );
  assert.deepEqual(sentHistory, [{ role: 'user', content: 'Contexte.' }]);
});
