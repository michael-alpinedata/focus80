const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-intake.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  () => ({}),
  loaded,
  loaded.exports,
);
const { requestProjectIntake } = loaded.exports;

const proposal = {
  title: 'Apprendre la photo',
  description: 'Pratiquer la photographie',
  type: 'À finalité',
  importance: 'Important',
  importance_justification: 'Cet objectif compte pour vous.',
  deadline: null,
};

test('project intake uses its fixed gateway route and sends prior chat history', async () => {
  const calls = [];
  const response = {
    operation: 'project_intake',
    result: { assistant_message: 'Quel appareil avez-vous ?', proposal: null },
  };
  const history = [
    { role: 'assistant', content: 'Quel type de photographie ?' },
    { role: 'user', content: 'La photographie de nature.' },
  ];

  const result = await requestProjectIntake({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: response, error: null };
      },
    },
  }, 'Je préfère prendre des photos dehors.', history);

  assert.deepEqual(result, response.result);
  assert.deepEqual(calls, [[
    'ai-gateway/project-intake',
    {
      body: {
        input: {
          message: 'Je préfère prendre des photos dehors.',
          history,
        },
      },
    },
  ]]);
  assert.equal(Object.hasOwn(calls[0][1].body, 'operation'), false);
  for (const field of ['prompt', 'model', 'provider', 'budget']) {
    assert.equal(Object.hasOwn(calls[0][1].body, field), false);
  }
});

test('project intake accepts only the confirmed importance scale and keeps missing values neutral', async () => {
  for (const importance of ['Secondaire', 'Important', 'Prioritaire', null]) {
    const data = {
      operation: 'project_intake',
      result: {
        assistant_message: 'Voici votre proposition.',
        proposal: { ...proposal, importance },
      },
    };
    const result = await requestProjectIntake({
      functions: { invoke: async () => ({ data, error: null }) },
    }, 'Mon projet.', []);
    assert.equal(result.proposal.importance, importance);
    assert.equal(result.proposal.deadline, null);
  }

  await assert.rejects(
    requestProjectIntake({
      functions: {
        invoke: async () => ({
          data: {
            operation: 'project_intake',
            result: {
              assistant_message: 'Proposition',
              proposal: { ...proposal, importance: 'Urgent' },
            },
          },
          error: null,
        }),
      },
    }, 'Mon projet.', []),
    /indisponible/,
  );
});

test('project intake rejects invalid input before invoking the gateway and hides invocation errors', async () => {
  let calls = 0;
  const client = {
    functions: {
      invoke: async () => {
        calls += 1;
        throw new Error('private gateway details');
      },
    },
  };

  await assert.rejects(
    requestProjectIntake(client, ' '.repeat(2), []),
    /1 à 4 000 caractères/,
  );
  assert.equal(calls, 0);

  await assert.rejects(
    requestProjectIntake(client, 'Mon projet.', []),
    error => {
      assert.equal(error.message.includes('private gateway details'), false);
      return /continuer le guidage/.test(error.message);
    },
  );
  assert.equal(calls, 1);
});

test('project intake keeps history within the gateway payload limits', async () => {
  let sent;
  const history = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `${index}`.padEnd(1_200, 'x'),
  }));
  await requestProjectIntake({
    functions: {
      invoke: async (_name, options) => {
        sent = options.body.input.history;
        return {
          data: {
            operation: 'project_intake',
            result: { assistant_message: 'Une précision ?', proposal: null },
          },
          error: null,
        };
      },
    },
  }, 'Réponse.', history);

  assert.ok(sent.length <= 8);
  assert.ok(sent.reduce((size, item) => size + item.content.length, 0) <= 5_000);
});
