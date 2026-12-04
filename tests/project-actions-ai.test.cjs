const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-actions-ai.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
const {
  requestDecomposeActionProposal,
  requestNextActionProposal,
  requestReplacementActionProposal,
} = loaded.exports;

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const stepId = '123e4567-e89b-12d3-a456-426614174001';
const result = {
  operation: 'next_action',
  result: {
    assistant_message: 'Voici une proposition à confirmer.',
    proposal: {
      title: 'Rédiger le plan initial',
      description: '',
      completion_criteria: 'Un plan court est prêt à être utilisé.',
      estimated_duration_minutes: 20,
    },
  },
};

test('next-action client sends only the fixed route and permitted input fields', async () => {
  const calls = [];
  const history = [
    { role: 'assistant', content: 'Quel résultat visez-vous ?' },
    { role: 'user', content: 'Une première version du portfolio.' },
  ];
  const response = await requestNextActionProposal({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: result, error: null };
      },
    },
  }, projectId, stepId, '  Rester sur une première version.  ', history);

  assert.deepEqual(response, result.result);
  assert.deepEqual(calls, [[
    'ai-gateway/next-action',
    {
      body: {
        input: {
          project_id: projectId,
          step_id: stepId,
          message: '  Rester sur une première version.  ',
          history,
        },
      },
    },
  ]]);
  const body = calls[0][1].body;
  for (const field of [
    'operation',
    'prompt',
    'model',
    'provider',
    'budget',
    'weight',
    'status',
    'position',
    'user_id',
  ]) {
    assert.equal(Object.hasOwn(body, field), false);
    assert.equal(Object.hasOwn(body.input, field), false);
  }
});

test('next-action client omits optional fields and accepts an empty message', async () => {
  const calls = [];
  await requestNextActionProposal({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: { ...result, result: { ...result.result, proposal: null } }, error: null };
      },
    },
  }, projectId, stepId, '');

  assert.deepEqual(calls[0][1].body, {
    input: { project_id: projectId, step_id: stepId, message: '' },
  });
  assert.equal(Object.hasOwn(calls[0][1].body.input, 'history'), false);
});

test('next-action client rejects invalid identifiers, message bounds, and history before invoke', async () => {
  let calls = 0;
  const client = {
    functions: {
      invoke: async () => {
        calls += 1;
        return { data: result, error: null };
      },
    },
  };
  for (const args of [
    ['not-a-uuid', stepId],
    [projectId, 'not-a-uuid'],
    [projectId, stepId, 'x'.repeat(4_001)],
    [projectId, stepId, undefined, Array(9).fill({ role: 'user', content: 'x' })],
    [projectId, stepId, undefined, [{ role: 'system', content: 'x' }]],
    [projectId, stepId, undefined, [{ role: 'user', content: 'x'.repeat(1_201) }]],
    [projectId, stepId, undefined, Array(5).fill({ role: 'assistant', content: 'x'.repeat(1_001) })],
    [projectId, stepId, undefined, [{ role: 'user', content: 'x', extra: true }]],
  ]) {
    await assert.rejects(requestNextActionProposal(client, ...args));
  }
  assert.equal(calls, 0);
});

test('next-action client rejects provider fields outside the public proposal contract', async () => {
  const invalid = [
    { ...result, operation: 'roadmap_proposal' },
    { ...result, extra: true },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, weight: 1 },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, status: 'Active' },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, position: 0 },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, id: 'database-id' },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, title: ' ' },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, completion_criteria: '' },
      },
    },
    {
      ...result,
      result: {
        ...result.result,
        proposal: { ...result.result.proposal, estimated_duration_minutes: 1.5 },
      },
    },
  ];
  for (const data of invalid) {
    await assert.rejects(
      requestNextActionProposal({
        functions: { invoke: async () => ({ data, error: null }) },
      }, projectId, stepId),
      /indisponible/,
    );
  }
});

test('replacement client sends only project and step IDs and validates the dedicated response operation', async () => {
  const calls = [];
  const replacementResult = { ...result, operation: 'replace_action' };
  const response = await requestReplacementActionProposal({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: replacementResult, error: null };
      },
    },
  }, projectId, stepId);
  assert.deepEqual(response, result.result);
  assert.deepEqual(calls, [[
    'ai-gateway/replace-action',
    { body: { input: { project_id: projectId, step_id: stepId } } },
  ]]);
  assert.deepEqual(Object.keys(calls[0][1].body.input).sort(), ['project_id', 'step_id']);

  await assert.rejects(requestReplacementActionProposal({
    functions: {
      invoke: async () => ({ data: result, error: null }),
    },
  }, projectId, stepId), /indisponible/);
});

test('replacement client rejects invalid identifiers and reports a null proposal as a valid empty response', async () => {
  let calls = 0;
  const client = {
    functions: {
      invoke: async () => {
        calls += 1;
        return {
          data: {
            operation: 'replace_action',
            result: { assistant_message: 'Aucune proposition disponible.', proposal: null },
          },
          error: null,
        };
      },
    },
  };
  await assert.rejects(requestReplacementActionProposal(client, 'bad-id', stepId));
  assert.deepEqual(
    await requestReplacementActionProposal(client, projectId, stepId),
    { assistant_message: 'Aucune proposition disponible.', proposal: null },
  );
  assert.equal(calls, 1);
});

test('decompose client sends only allowed input fields to the fixed route', async () => {
  const calls = [];
  const decomposeResponse = {
    operation: 'decompose_action',
    result: {
      assistant_message: 'Voici deux petites actions pour démarrer.',
      proposal: {
        actions: [
          {
            title: 'Ouvrir le document',
            description: '',
            completion_criteria: 'Un document vierge est prêt.',
            estimated_duration_minutes: 5,
          },
          {
            title: 'Écrire trois titres',
            description: 'Sans chercher à rédiger les paragraphes.',
            completion_criteria: 'Trois titres sont notés.',
          },
        ],
      },
    },
  };
  const action = {
    title: 'Rédiger le plan initial',
    description: 'Plan du premier jet.',
    completion_criteria: 'Un plan court est prêt.',
    estimated_duration_minutes: 20,
  };
  const response = await requestDecomposeActionProposal({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: decomposeResponse, error: null };
      },
    },
  }, projectId, stepId, action, 'Commencer très simplement.');

  assert.deepEqual(response, decomposeResponse.result);
  assert.deepEqual(calls, [[
    'ai-gateway/decompose-action',
    {
      body: {
        input: {
          project_id: projectId,
          step_id: stepId,
          action,
          message: 'Commencer très simplement.',
        },
      },
    },
  ]]);
  const body = calls[0][1].body;
  for (const field of ['operation', 'prompt', 'model', 'provider', 'budget', 'weight', 'status', 'position', 'user_id', 'id']) {
    assert.equal(Object.hasOwn(body, field), false);
    assert.equal(Object.hasOwn(body.input, field), false);
    assert.equal(Object.hasOwn(body.input.action, field), false);
  }
});

test('decompose client rejects invalid identifiers, out-of-bounds action fields, and extra properties before invoke', async () => {
  let calls = 0;
  const client = {
    functions: {
      invoke: async () => {
        calls += 1;
        return { data: {}, error: null };
      },
    },
  };
  const validAction = {
    title: 'Rédiger le plan',
    description: '',
    completion_criteria: 'Un plan court est prêt.',
  };
  for (const args of [
    ['bad-id', stepId, validAction],
    [projectId, 'bad-id', validAction],
    [projectId, stepId, { ...validAction, title: ' ' }],
    [projectId, stepId, { ...validAction, title: 'x'.repeat(301) }],
    [projectId, stepId, { ...validAction, description: 'x'.repeat(1_201) }],
    [projectId, stepId, { ...validAction, completion_criteria: ' ' }],
    [projectId, stepId, { ...validAction, completion_criteria: 'x'.repeat(1_201) }],
    [projectId, stepId, { ...validAction, estimated_duration_minutes: 0 }],
    [projectId, stepId, { ...validAction, estimated_duration_minutes: 1.5 }],
    [projectId, stepId, { ...validAction, weight: 1 }],
    [projectId, stepId, { ...validAction, status: 'Active' }],
    [projectId, stepId, { ...validAction, id: 'db-id' }],
    [projectId, stepId, validAction, 'x'.repeat(4_001)],
  ]) {
    await assert.rejects(requestDecomposeActionProposal(client, ...args), /invalide/);
  }
  assert.equal(calls, 0);
});

test('decompose client validates 2 to 4 actions, accepts null proposal, and rejects invalid provider payloads', async () => {
  const validAction = {
    title: 'Action 1',
    description: '',
    completion_criteria: 'Critère 1',
  };
  const nullResult = await requestDecomposeActionProposal({
    functions: {
      invoke: async () => ({
        data: {
          operation: 'decompose_action',
          result: { assistant_message: 'Aucune décomposition nécessaire.', proposal: null },
        },
        error: null,
      }),
    },
  }, projectId, stepId, validAction);
  assert.deepEqual(nullResult, {
    assistant_message: 'Aucune décomposition nécessaire.',
    proposal: null,
  });

  const invalidResponses = [
    { operation: 'next_action', result: { assistant_message: 'ok', proposal: null } },
    {
      operation: 'decompose_action',
      result: { assistant_message: 'ok', proposal: { actions: [] } },
    },
    {
      operation: 'decompose_action',
      result: { assistant_message: 'ok', proposal: { actions: [validAction] } },
    },
    {
      operation: 'decompose_action',
      result: {
        assistant_message: 'ok',
        proposal: {
          actions: [1, 2, 3, 4, 5].map(n => ({ ...validAction, title: `Action ${n}` })),
        },
      },
    },
    {
      operation: 'decompose_action',
      result: {
        assistant_message: 'ok',
        proposal: {
          actions: [validAction, { ...validAction, weight: 1 }],
        },
      },
    },
    {
      operation: 'decompose_action',
      result: {
        assistant_message: 'ok',
        proposal: {
          actions: [validAction, { ...validAction, status: 'Active' }],
        },
      },
    },
  ];
  for (const data of invalidResponses) {
    await assert.rejects(
      requestDecomposeActionProposal({
        functions: { invoke: async () => ({ data, error: null }) },
      }, projectId, stepId, validAction),
      /indisponible/,
    );
  }
});
