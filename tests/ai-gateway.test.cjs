const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const logicPath = path.resolve('supabase/functions/ai-gateway/logic.ts');
const source = readFileSync(logicPath, 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
const { createAiGateway } = loaded.exports;
const contextSource = readFileSync(
  path.resolve('supabase/functions/ai-gateway/next-action-context.ts'),
  'utf8',
);
const { outputText: contextOutput } = ts.transpileModule(contextSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const loadedContext = { exports: {} };
new Function('require', 'module', 'exports', contextOutput)(
  require,
  loadedContext,
  loadedContext.exports,
);
const { createNextActionContextLoader } = loadedContext.exports;
const replacementContextSource = readFileSync(
  path.resolve('supabase/functions/ai-gateway/replace-action-context.ts'),
  'utf8',
);
const { outputText: replacementContextOutput } = ts.transpileModule(
  replacementContextSource,
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  },
);
const loadedReplacementContext = { exports: {} };
new Function('require', 'module', 'exports', replacementContextOutput)(
  require,
  loadedReplacementContext,
  loadedReplacementContext.exports,
);
const { createReplacementContextLoader } = loadedReplacementContext.exports;

const validRequest = {
  input: {
    message: 'Je veux apprendre la photographie.',
    history: [],
  },
};
const providerResult = {
  assistant_message: 'Quel type de photographie souhaitez-vous apprendre ?',
  proposal: null,
};
const roadmapProviderResult = {
  assistant_message: 'Voici une progression possible à examiner.',
  proposal: {
    steps: [
      {
        name: 'Choisir un sujet',
        description: '',
        milestone_date: null,
      },
    ],
  },
};
const nextActionProviderResult = {
  assistant_message: 'Commencez par préparer une première version simple.',
  proposal: {
    title: 'Rédiger le plan initial',
    description: 'Notez les idées principales sans chercher à les finaliser.',
    completion_criteria: 'Un plan court permet de commencer la prochaine étape.',
    estimated_duration_minutes: 20,
  },
};
const nextActionContext = {
  status: 'ready',
  context: {
    project_title: 'Créer un portfolio',
    project_description: 'Mettre en ligne une première sélection de travaux.',
    step_name: 'Préparer une première version',
    step_description: 'Rassembler quelques réalisations représentatives.',
  },
};
const replacementContext = {
  status: 'ready',
  context: {
    project_title: 'Créer un portfolio',
    project_description: 'Mettre en ligne une première sélection de travaux.',
    step_name: 'Préparer une première version',
    step_description: 'Rassembler quelques réalisations représentatives.',
    refusals: [{
      title: 'Créer un site complet',
      description: 'Construire toutes les pages avant publication.',
      completion_criteria: 'Le site complet est publié.',
      rejection_reason: 'Trop ambitieux pour commencer.',
    }],
  },
};

function setup(overrides = {}) {
  const calls = [];
  const contextCalls = [];
  const replacementContextCalls = [];
  const state = {
    now: 1_000,
    userId: 'user-1',
    authenticate: async () => ({ id: state.userId }),
    apiKey: 'configured-server-side',
    sleep: async () => {},
    contextResult: nextActionContext,
    replacementContextResult: replacementContext,
    loadNextActionContext: async (...args) => {
      contextCalls.push(args);
      return state.contextResult;
    },
    loadReplacementContext: async (...args) => {
      replacementContextCalls.push(args);
      return state.replacementContextResult;
    },
    provider: async (_url, options) => {
      calls.push({ url: _url, options });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(providerResult) } }],
      });
    },
    ...overrides,
  };
  const handler = createAiGateway({
    authenticate: (token) => state.authenticate(token),
    loadNextActionContext: (...args) => state.loadNextActionContext(...args),
    loadReplacementContext: (...args) => state.loadReplacementContext(...args),
    getApiKey: () => state.apiKey,
    fetch: (...args) => state.provider(...args),
    now: () => state.now,
    sleep: (milliseconds) => state.sleep(milliseconds),
    timeoutSignal: () => new AbortController().signal,
    hash: async (value) => value,
  });
  const send = (
    body = validRequest,
    headers = {},
    route = '/functions/v1/ai-gateway/project-intake',
  ) =>
    handler(
      new Request(`https://example.test${route}`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer user-access-token',
          'content-type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    );
  return { calls, contextCalls, replacementContextCalls, handler, send, state };
}

test('valid intake returns its typed result and sends only operation data to Groq', async () => {
  const { calls, send } = setup();
  const response = await send();
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body, { operation: 'project_intake', result: providerResult });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  const providerBody = JSON.parse(calls[0].options.body);
  assert.equal(providerBody.model, 'openai/gpt-oss-20b');
  assert.equal(providerBody.max_completion_tokens, 650);
  assert.deepEqual(providerBody.response_format, { type: 'json_object' });
  assert.deepEqual(providerBody.messages.slice(1), [
    { role: 'user', content: validRequest.input.message },
  ]);
  assert.equal(JSON.stringify(providerBody).includes('user-1'), false);
  assert.equal(JSON.stringify(providerBody).includes('project_intake'), false);
});

test('malformed or unsupported input is rejected before any provider request', async () => {
  const { calls, send } = setup();
  for (const invalid of [
    { ...validRequest, extra: 'unexpected' },
    { ...validRequest, operation: 'project_intake' },
    { ...validRequest, prompt: 'client prompt' },
    { ...validRequest, model: 'client model' },
    { ...validRequest, provider: 'client provider' },
    { ...validRequest, budget: 999 },
    { ...validRequest, max_completion_tokens: 999 },
    { input: { ...validRequest.input, operation: 'project_intake' } },
    { input: { message: ' ' } },
    { ...validRequest, input: { ...validRequest.input, history: [{ role: 'system', content: 'x' }] } },
    { ...validRequest, input: { ...validRequest.input, unrelated_project_data: 'private' } },
  ]) {
    const response = await send(invalid);
    assert.equal(response.status, 400);
    assert.deepEqual((await response.json()).error.code, 'invalid_request');
  }
  assert.equal(calls.length, 0);
});

test('missing and invalid authentication are rejected before parsing or provider use', async () => {
  const { calls, contextCalls, replacementContextCalls, handler } = setup({
    authenticate: async () => null,
  });
  for (const route of [
    '/functions/v1/ai-gateway/project-intake',
    '/functions/v1/ai-gateway/replace-action',
    '/functions/v1/ai-gateway/decompose-action',
  ]) {
    const missing = await handler(
      new Request(`https://example.test${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'not-json',
      }),
    );
    assert.equal(missing.status, 401);
    assert.deepEqual((await missing.json()).error.code, 'unauthorized');
    const response = await handler(
      new Request(`https://example.test${route}`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer invalid-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify(validRequest),
      }),
    );
    assert.equal(response.status, 401);
  }
  assert.equal(calls.length, 0);
  assert.equal(contextCalls.length, 0);
  assert.equal(replacementContextCalls.length, 0);
});

test('provider and configuration failures return generic responses without upstream details', async () => {
  const failure = setup({
    provider: async () => new Response('private upstream diagnostic', { status: 500 }),
  });
  const providerResponse = await failure.send();
  const providerBody = await providerResponse.text();
  assert.equal(providerResponse.status, 502);
  assert.equal(providerBody.includes('private upstream diagnostic'), false);

  const missingConfig = setup({ apiKey: undefined });
  const configResponse = await missingConfig.send();
  const configBody = await configResponse.text();
  assert.equal(configResponse.status, 503);
  assert.equal(configBody.includes('GROQ_API_KEY'), false);
  assert.equal(missingConfig.calls.length, 0);

  const timedOut = setup({
    provider: async () => {
      throw new Error('private transport diagnostic');
    },
  });
  const timeoutResponse = await timedOut.send();
  const timeoutBody = await timeoutResponse.text();
  assert.equal(timeoutResponse.status, 503);
  assert.equal(timeoutBody.includes('private transport diagnostic'), false);
});

test('configured credentials are absent from client responses and captured diagnostics', async () => {
  const fakeCredentialSentinel = 'SYNTHETIC_GROQ_CREDENTIAL_FOR_TEST_ONLY';
  const failure = setup({
    apiKey: fakeCredentialSentinel,
    provider: async () =>
      new Response(`upstream diagnostic ${fakeCredentialSentinel}`, { status: 500 }),
  });
  const diagnosticMethods = ['debug', 'error', 'info', 'log', 'trace', 'warn'];
  const originalMethods = new Map(
    diagnosticMethods.map((method) => [method, console[method]]),
  );
  const capturedDiagnostics = [];
  for (const method of diagnosticMethods) {
    console[method] = (...args) => {
      capturedDiagnostics.push(
        args.map((value) => {
          if (typeof value === 'string') return value;
          try {
            return JSON.stringify(value) ?? String(value);
          } catch {
            return '[unserializable diagnostic]';
          }
        }).join(' '),
      );
    };
  }

  try {
    const response = await failure.send();
    const responseBody = await response.text();
    assert.equal(response.status, 502);
    assert.equal(
      responseBody.includes(fakeCredentialSentinel),
      false,
      'client response must not disclose a configured credential',
    );
    assert.equal(
      capturedDiagnostics.join('\n').includes(fakeCredentialSentinel),
      false,
      'captured diagnostics must not disclose a configured credential',
    );
  } finally {
    for (const method of diagnosticMethods) {
      console[method] = originalMethods.get(method);
    }
  }
});

test('provider output is validated before a success response is returned', async () => {
  const malformed = setup({
    provider: async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify({ assistant_message: 'ok', proposal: { importance: 'Urgent' } }) } }],
      }),
  });
  const response = await malformed.send();
  assert.equal(response.status, 502);
  assert.deepEqual((await response.json()).error.code, 'provider_error');
});

test('successful identical inputs are cached per user, without sharing between users', async () => {
  const { calls, send, state } = setup();
  await send();
  await send();
  state.userId = 'user-2';
  await send();
  assert.equal(calls.length, 2);
});

test('provider requests are serialized within an isolate', async () => {
  let active = 0;
  let maximumActive = 0;
  const { send } = setup({
    provider: async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return Response.json({
        choices: [{ message: { content: JSON.stringify(providerResult) } }],
      });
    },
  });
  const first = send();
  const second = send({
    input: { message: 'Un autre projet.' },
  });
  await Promise.all([first, second]);
  assert.equal(maximumActive, 1);
});

test('429 responses use bounded retries and expose only safe rate-limit metadata', async () => {
  let attempts = 0;
  const waits = [];
  const { send } = setup({
    sleep: async (milliseconds) => waits.push(milliseconds),
    provider: async () => {
      attempts += 1;
      return new Response('private provider response', {
        status: 429,
        headers: {
          'retry-after': '30',
          'x-ratelimit-remaining-requests': '0',
          'x-ratelimit-reset-tokens': '4.5s',
        },
      });
    },
  });
  const response = await send();
  const body = await response.text();
  assert.equal(response.status, 429);
  assert.equal(attempts, 1);
  assert.deepEqual(waits, []);
  assert.equal(body.includes('private provider response'), false);
  assert.equal(body.includes('"remaining_requests":0'), true);
  assert.equal(body.includes('"reset_tokens_seconds":4.5'), true);
  assert.equal(body.includes('"retry_after_seconds":30'), true);
});

test('small retry-after values trigger at most bounded retries', async () => {
  let attempts = 0;
  const waits = [];
  const { send } = setup({
    sleep: async (milliseconds) => waits.push(milliseconds),
    provider: async () => {
      attempts += 1;
      return new Response(null, { status: 429, headers: { 'retry-after': '0' } });
    },
  });
  const response = await send();
  assert.equal(response.status, 429);
  assert.equal(attempts, 3);
  assert.deepEqual(waits, [200, 400]);
});

test('per-isolate token usage is bounded and recovers after the rolling window', async () => {
  const { calls, send, state } = setup();
  let limited;
  for (let index = 0; index < 10; index += 1) {
    limited = await send({
      input: { message: `Unique intake request ${index}` },
    });
    if (limited.status === 429) break;
  }
  assert.equal(limited.status, 429);
  assert.equal(calls.length < 10, true);
  state.now += 60_001;
  const afterWindow = await send({
    input: { message: 'A new request after the limit window.' },
  });
  assert.equal(afterWindow.status, 200);
});

test('preflight requests are supported and other methods are rejected', async () => {
  const { handler } = setup();
  const route = 'https://example.test/functions/v1/ai-gateway/project-intake';
  const preflight = await handler(new Request(route, { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  const get = await handler(new Request(route, { method: 'GET' }));
  assert.equal(get.status, 405);
});

test('roadmap proposal route validates its contract and returns only approved schema fields', async () => {
  const { calls, send } = setup({
    provider: async (_url, options) => {
      calls.push({ url: _url, options });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(roadmapProviderResult) } }],
      });
    },
  });
  const response = await send(
    {
      input: {
        project_id: '123e4567-e89b-12d3-a456-426614174000',
        message: 'Propose un parcours initial.',
        history: [{ role: 'user', content: 'Je vise un premier résultat concret.' }],
      },
    },
    {},
    '/functions/v1/ai-gateway/roadmap-proposal',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    operation: 'roadmap_proposal',
    result: roadmapProviderResult,
  });
  assert.equal(calls.length, 1);
  const providerBody = JSON.parse(calls[0].options.body);
  assert.equal(providerBody.max_completion_tokens, 800);
  assert.equal(providerBody.model, 'openai/gpt-oss-20b');
  assert.deepEqual(providerBody.messages.slice(1), [
    { role: 'user', content: 'Je vise un premier résultat concret.' },
    { role: 'user', content: 'Propose un parcours initial.' },
  ]);
  assert.equal(JSON.stringify(providerBody).includes('123e4567-e89b-12d3-a456-426614174000'), false);
  assert.equal(JSON.stringify(providerBody).includes('roadmap_proposal'), false);
});

test('invalid roadmap payloads are rejected before provider use', async () => {
  const { calls, send } = setup();
  const validInput = {
    project_id: '123e4567-e89b-12d3-a456-426614174000',
    message: 'Propose un parcours initial.',
  };
  const invalidBodies = [
    { input: { ...validInput, project_id: 'project-1' } },
    { input: { ...validInput, message: ' ' } },
    { input: { ...validInput, message: 'x'.repeat(4_001) } },
    { input: { ...validInput, extra: true } },
    { input: { ...validInput, operation: 'roadmap_proposal' } },
    { input: { ...validInput, history: Array(9).fill({ role: 'user', content: 'x' }) } },
    { input: { ...validInput, history: [{ role: 'user', content: 'x'.repeat(1_201) }] } },
    { input: { ...validInput, history: Array(5).fill({ role: 'assistant', content: 'x'.repeat(1_001) }) } },
    { input: { ...validInput, history: [{ role: 'system', content: 'x' }] } },
    { input: { ...validInput, history: [{ role: 'user', content: 'x', extra: true }] } },
    { input: { ...validInput }, prompt: 'forbidden' },
    { input: { ...validInput }, model: 'forbidden' },
    { input: { ...validInput }, provider: 'forbidden' },
    { input: { ...validInput }, budget: 12 },
  ];
  for (const body of invalidBodies) {
    const response = await send(
      body,
      {},
      '/functions/v1/ai-gateway/roadmap-proposal',
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_request');
  }
  assert.equal(calls.length, 0);
});

test('roadmap provider output rejects non-schema fields and invalid dates', async () => {
  const invalidResults = [
    { ...roadmapProviderResult, extra: true },
    {
      assistant_message: 'Proposition.',
      proposal: { steps: [{ name: 'Une étape', description: '', milestone_date: null, weight: 1 }] },
    },
    {
      assistant_message: 'Proposition.',
      proposal: { steps: [{ name: 'Une étape', description: '', milestone_date: '2026-02-30' }] },
    },
    {
      assistant_message: 'Proposition.',
      proposal: { steps: [{ name: ' ', description: '', milestone_date: null }] },
    },
    {
      assistant_message: 'Proposition.',
      proposal: { steps: [{ name: 'Une étape', description: '', milestone_date: null, status: 'En cours' }] },
    },
  ];
  for (const result of invalidResults) {
    const malformed = setup({
      provider: async () => Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      }),
    });
    const response = await malformed.send(
      { input: { project_id: '123e4567-e89b-12d3-a456-426614174000', message: 'Propose un parcours.' } },
      {},
      '/functions/v1/ai-gateway/roadmap-proposal',
    );
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error.code, 'provider_error');
  }
});

test('next-action route uses authenticated project and current-step context without sending ids', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const history = [
    { role: 'assistant', content: 'Quel est le résultat visé ?' },
    { role: 'user', content: 'Une première version du portfolio.' },
  ];
  const { calls, contextCalls, send } = setup({
    provider: async (_url, options) => {
      calls.push({ url: _url, options });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(nextActionProviderResult) } }],
      });
    },
  });
  const response = await send(
    { input: { project_id: projectId, step_id: stepId, history } },
    {},
    '/functions/v1/ai-gateway/next-action',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    operation: 'next_action',
    result: nextActionProviderResult,
  });
  assert.deepEqual(contextCalls, [['user-access-token', projectId, stepId]]);
  assert.equal(calls.length, 1);
  const providerBody = JSON.parse(calls[0].options.body);
  assert.equal(providerBody.model, 'openai/gpt-oss-20b');
  assert.equal(providerBody.max_completion_tokens, 650);
  assert.deepEqual(providerBody.response_format, { type: 'json_object' });
  assert.equal(providerBody.messages[1].content, history[0].content);
  assert.equal(providerBody.messages[2].content, history[1].content);
  const providerPrompt = providerBody.messages[3].content;
  assert.match(providerPrompt, /Créer un portfolio/);
  assert.match(providerPrompt, /Préparer une première version/);
  assert.match(providerPrompt, /Rassembler quelques réalisations/);
  for (const privateValue of [projectId, stepId, 'user-1']) {
    assert.equal(JSON.stringify(providerBody).includes(privateValue), false);
  }
});

test('replace-action route uses the bounded project refusal history without sending IDs to Groq', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const { calls, replacementContextCalls, send } = setup({
    provider: async (_url, options) => {
      calls.push({ url: _url, options });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(nextActionProviderResult) } }],
      });
    },
  });
  const response = await send(
    { input: { project_id: projectId, step_id: stepId } },
    {},
    '/functions/v1/ai-gateway/replace-action',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    operation: 'replace_action',
    result: nextActionProviderResult,
  });
  assert.deepEqual(replacementContextCalls, [['user-access-token', projectId, stepId]]);
  const providerBody = JSON.parse(calls[0].options.body);
  assert.equal(providerBody.model, 'openai/gpt-oss-20b');
  assert.equal(providerBody.max_completion_tokens, 650);
  const prompt = providerBody.messages[1].content;
  assert.match(prompt, /Trop ambitieux pour commencer/);
  assert.match(prompt, /Créer un site complet/);
  for (const privateValue of [projectId, stepId, 'user-1', 'database-id']) {
    assert.equal(JSON.stringify(providerBody).includes(privateValue), false);
  }
});

test('replace-action payload is an ID-only allowlist and invalid contexts prevent provider requests', async () => {
  const { calls, replacementContextCalls, send, state } = setup();
  const validInput = {
    project_id: '123e4567-e89b-12d3-a456-426614174000',
    step_id: '123e4567-e89b-12d3-a456-426614174001',
  };
  for (const input of [
    {},
    { project_id: validInput.project_id },
    { ...validInput, message: 'not permitted' },
    { ...validInput, rejection_reason: 'not permitted' },
    { ...validInput, project_id: 'not-a-uuid' },
    { ...validInput, prompt: 'forbidden' },
    { ...validInput, model: 'forbidden' },
    { ...validInput, provider: 'forbidden' },
    { ...validInput, budget: 50 },
    { ...validInput, user_id: 'forbidden' },
    { ...validInput, id: 'database-id' },
  ]) {
    const response = await send(
      { input },
      {},
      '/functions/v1/ai-gateway/replace-action',
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_request');
  }
  const expandedRoot = await send(
    { input: validInput, operation: 'replace_action' },
    {},
    '/functions/v1/ai-gateway/replace-action',
  );
  assert.equal(expandedRoot.status, 400);
  assert.equal(replacementContextCalls.length, 0);
  assert.equal(calls.length, 0);

  state.replacementContextResult = { status: 'invalid_context' };
  const invalidContext = await send(
    { input: validInput },
    {},
    '/functions/v1/ai-gateway/replace-action',
  );
  assert.equal(invalidContext.status, 404);
  assert.equal(calls.length, 0);

  state.replacementContextResult = { status: 'active_action_exists' };
  const activeResponse = await send(
    { input: validInput },
    {},
    '/functions/v1/ai-gateway/replace-action',
  );
  assert.equal(activeResponse.status, 409);
  assert.equal((await activeResponse.json()).error.code, 'active_action_exists');
  assert.equal(calls.length, 0);
});

test('replacement context loader applies session RLS, validates current project step, and bounds same-project refusals', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const calls = [];
  const loader = createReplacementContextLoader({
    supabaseUrl: 'https://project.example.test',
    anonKey: 'public-anon-key',
    fetch: async (url, options) => {
      const requestUrl = new URL(url);
      calls.push({ requestUrl, options });
      if (options.headers.Authorization !== 'Bearer owner-token') {
        return Response.json([]);
      }
      if (requestUrl.pathname.endsWith('/project_actions')) {
        return requestUrl.searchParams.get('status') === 'eq.Active'
          ? Response.json([])
          : Response.json(Array.from({ length: 5 }, (_, index) => ({
            title: `Rassembler le portfolio ${index + 1}`,
            description: 'x'.repeat(1_000),
            completion_criteria: 'Un résultat complet est en ligne.',
            rejection_reason: 'Trop vaste.',
          })));
      }
      if (requestUrl.pathname.endsWith('/projects')) {
        return Response.json([{
          id: projectId,
          title: 'Portfolio',
          description: 'Une sélection de réalisations.',
        }]);
      }
      if (requestUrl.pathname.endsWith('/project_steps')) {
        return Response.json([{
          id: stepId,
          project_id: projectId,
          name: 'Préparer',
          description: 'Choisir quelques réalisations.',
        }]);
      }
      return new Response(null, { status: 404 });
    },
  });
  const result = await loader('owner-token', projectId, stepId);
  assert.equal(result.status, 'ready');
  assert.equal(result.context.refusals.length, 4);
  assert.equal(result.context.refusals[0].description.length, 800);
  assert.equal(result.context.refusals[0].title, 'Rassembler le portfolio 1');
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.options.headers.apikey === 'public-anon-key'));
  assert.ok(calls.every(call => call.options.headers.Authorization === 'Bearer owner-token'));
  const refusedQuery = calls.find(call =>
    call.requestUrl.pathname.endsWith('/project_actions') &&
    call.requestUrl.searchParams.get('status') === 'eq.Refusée',
  );
  assert.equal(refusedQuery.requestUrl.searchParams.get('project_id'), `eq.${projectId}`);
  assert.equal(refusedQuery.requestUrl.searchParams.get('limit'), '4');
  assert.equal(refusedQuery.requestUrl.searchParams.get('order'), 'created_at.desc');
  assert.equal(
    refusedQuery.requestUrl.searchParams.get('select'),
    'title,description,completion_criteria,rejection_reason',
  );
  for (const privateValue of [projectId, stepId, 'owner-token']) {
    assert.equal(JSON.stringify(result.context).includes(privateValue), false);
  }

  const foreignProject = await loader('other-user-token', projectId, stepId);
  assert.deepEqual(foreignProject, { status: 'invalid_context' });
});

test('next-action payload rejects missing, extra, malformed, or oversized fields before context/provider use', async () => {
  const { calls, contextCalls, send, state } = setup();
  const validInput = {
    project_id: '123e4567-e89b-12d3-a456-426614174000',
    step_id: '123e4567-e89b-12d3-a456-426614174001',
  };
  const invalidBodies = [
    {},
    { input: { step_id: validInput.step_id } },
    { input: { ...validInput, step_id: 'not-a-uuid' } },
    { input: { ...validInput, message: 'x'.repeat(4_001) } },
    { input: { ...validInput, history: Array(9).fill({ role: 'user', content: 'x' }) } },
    { input: { ...validInput, history: [{ role: 'user', content: 'x'.repeat(1_201) }] } },
    { input: { ...validInput, history: Array(5).fill({ role: 'assistant', content: 'x'.repeat(1_001) }) } },
    { input: { ...validInput, history: [{ role: 'system', content: 'x' }] } },
    { input: { ...validInput, history: [{ role: 'user', content: 'x', extra: true }] } },
    { input: { ...validInput, operation: 'next_action' } },
    { input: { ...validInput, prompt: 'forbidden' } },
    { input: { ...validInput, model: 'forbidden' } },
    { input: { ...validInput, provider: 'forbidden' } },
    { input: { ...validInput, budget: 10 } },
    { input: { ...validInput, weight: 1 } },
    { input: { ...validInput, status: 'Active' } },
    { input: { ...validInput, position: 0 } },
    { input: { ...validInput, user_id: 'forbidden' } },
    { input: validInput, extra: true },
    { input: validInput, operation: 'next_action' },
  ];
  for (const body of invalidBodies) {
    const response = await send(
      body,
      {},
      '/functions/v1/ai-gateway/next-action',
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_request');
  }
  assert.equal(contextCalls.length, 0);
  assert.equal(calls.length, 0);

  state.provider = async () => Response.json({
    choices: [{ message: { content: JSON.stringify(nextActionProviderResult) } }],
  });
  const emptyMessage = await send(
    { input: { ...validInput, message: '' } },
    {},
    '/functions/v1/ai-gateway/next-action',
  );
  assert.equal(emptyMessage.status, 200);
  assert.equal(contextCalls.length, 1);
});

test('next-action invalid context and existing active action never call the provider', async () => {
  const invalidContext = setup({ contextResult: { status: 'invalid_context' } });
  const invalidResponse = await invalidContext.send(
    { input: { project_id: '123e4567-e89b-12d3-a456-426614174000', step_id: '123e4567-e89b-12d3-a456-426614174001' } },
    {},
    '/functions/v1/ai-gateway/next-action',
  );
  assert.equal(invalidResponse.status, 404);
  assert.equal(invalidContext.calls.length, 0);

  const existingAction = setup({ contextResult: { status: 'active_action_exists' } });
  const activeResponse = await existingAction.send(
    { input: { project_id: '123e4567-e89b-12d3-a456-426614174000', step_id: '123e4567-e89b-12d3-a456-426614174001' } },
    {},
    '/functions/v1/ai-gateway/next-action',
  );
  assert.equal(activeResponse.status, 409);
  assert.equal((await activeResponse.json()).error.code, 'active_action_exists');
  assert.equal(existingAction.calls.length, 0);
});

test('next-action context loader applies caller RLS credentials and verifies project-step association', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const calls = [];
  const loader = createNextActionContextLoader({
    supabaseUrl: 'https://project.example.test',
    anonKey: 'public-anon-key',
    fetch: async (url, options) => {
      const requestUrl = new URL(url);
      calls.push({ requestUrl, options });
      if (options.headers.Authorization !== 'Bearer owner-token') {
        return Response.json([]);
      }
      if (requestUrl.pathname.endsWith('/project_actions')) return Response.json([]);
      if (requestUrl.pathname.endsWith('/projects')) {
        return Response.json([{
          id: projectId,
          title: 'Portfolio',
          description: 'Une sélection de réalisations.',
        }]);
      }
      if (requestUrl.pathname.endsWith('/project_steps')) {
        return Response.json([{
          id: stepId,
          project_id: projectId,
          name: 'Préparer',
          description: 'Choisir quelques réalisations.',
        }]);
      }
      return new Response(null, { status: 404 });
    },
  });
  const context = await loader('owner-token', projectId, stepId);
  assert.deepEqual(context, {
    status: 'ready',
    context: {
      project_title: 'Portfolio',
      project_description: 'Une sélection de réalisations.',
      step_name: 'Préparer',
      step_description: 'Choisir quelques réalisations.',
    },
  });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.options.headers.apikey === 'public-anon-key'));
  const stepRequest = calls.find(call => call.requestUrl.pathname.endsWith('/project_steps'));
  assert.equal(stepRequest.requestUrl.searchParams.get('project_id'), `eq.${projectId}`);
  assert.equal(stepRequest.requestUrl.searchParams.get('status'), 'eq.En cours');
  const projectRequest = calls.find(call => call.requestUrl.pathname.endsWith('/projects'));
  assert.equal(projectRequest.requestUrl.searchParams.get('status'), 'eq.Actif');

  const foreignProject = await loader('other-user-token', projectId, stepId);
  assert.deepEqual(foreignProject, { status: 'invalid_context' });

  const mismatchedLoader = createNextActionContextLoader({
    supabaseUrl: 'https://project.example.test',
    anonKey: 'public-anon-key',
    fetch: async url => {
      const requestUrl = new URL(url);
      if (requestUrl.pathname.endsWith('/project_actions')) return Response.json([]);
      if (requestUrl.pathname.endsWith('/projects')) {
        return Response.json([{ id: projectId, title: 'Portfolio', description: '' }]);
      }
      return Response.json([{
        id: stepId,
        project_id: '123e4567-e89b-12d3-a456-426614174099',
        name: 'Foreign step',
        description: '',
      }]);
    },
  });
  assert.deepEqual(
    await mismatchedLoader('owner-token', projectId, stepId),
    { status: 'invalid_context' },
  );

  const ambiguousLoader = createNextActionContextLoader({
    supabaseUrl: 'https://project.example.test',
    anonKey: 'public-anon-key',
    fetch: async url => {
      const requestUrl = new URL(url);
      if (requestUrl.pathname.endsWith('/project_actions')) return Response.json([]);
      if (requestUrl.pathname.endsWith('/projects')) {
        return Response.json([{ id: projectId, title: 'Portfolio', description: '' }]);
      }
      return Response.json([
        { id: stepId, project_id: projectId, name: 'Current one', description: '' },
        { id: '123e4567-e89b-12d3-a456-426614174002', project_id: projectId, name: 'Current two', description: '' },
      ]);
    },
  });
  assert.deepEqual(
    await ambiguousLoader('owner-token', projectId, stepId),
    { status: 'invalid_context' },
  );
});

test('next-action provider output exposes only valid proposal fields', async () => {
  const valid = setup({
    provider: async () => Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            assistant_message: 'Voici une proposition.',
            proposal: {
              title: 'Préparer une version simple',
              description: '',
              completion_criteria: 'Une version minimale est disponible.',
            },
          }),
        },
      }],
    }),
  });
  const validResponse = await valid.send(
    { input: { project_id: '123e4567-e89b-12d3-a456-426614174000', step_id: '123e4567-e89b-12d3-a456-426614174001' } },
    {},
    '/functions/v1/ai-gateway/next-action',
  );
  assert.deepEqual((await validResponse.json()).result.proposal, {
    title: 'Préparer une version simple',
    description: '',
    completion_criteria: 'Une version minimale est disponible.',
  });

  const invalidResults = [
    { ...nextActionProviderResult, extra: true },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, weight: 1 } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, status: 'Active' } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, position: 0 } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, id: 'database-id' } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, title: ' ' } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, completion_criteria: '' } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, estimated_duration_minutes: 0 } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, estimated_duration_minutes: 1.5 } },
    { assistant_message: 'Proposition.', proposal: { ...nextActionProviderResult.proposal, estimated_duration_minutes: '20' } },
    { assistant_message: ' ', proposal: null },
  ];
  for (const result of invalidResults) {
    const malformed = setup({
      provider: async () => Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      }),
    });
    const response = await malformed.send(
      { input: { project_id: '123e4567-e89b-12d3-a456-426614174000', step_id: '123e4567-e89b-12d3-a456-426614174001' } },
      {},
      '/functions/v1/ai-gateway/next-action',
    );
    assert.equal(response.status, 502);
  }
});

test('decompose-action route validates context, hides IDs from Groq, and uses 800-token ceiling', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const decomposeResult = {
    assistant_message: 'Voici trois actions plus faciles à commencer.',
    proposal: {
      actions: [
        {
          title: 'Lister 3 idées',
          description: '',
          completion_criteria: 'Trois idées sont notées.',
          estimated_duration_minutes: 10,
        },
        {
          title: 'Choisir la plus simple',
          description: 'Sélectionner celle qui demande le moins d’effort.',
          completion_criteria: 'Une idée est retenue pour commencer.',
        },
      ],
    },
  };
  const { calls, contextCalls, send, state } = setup({
    provider: async (_url, options) => {
      calls.push({ url: _url, options });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(decomposeResult) } }],
      });
    },
  });
  const requestBody = {
    input: {
      project_id: projectId,
      step_id: stepId,
      action: {
        title: 'Rédiger le plan initial',
        description: 'Inclure les points principaux.',
        completion_criteria: 'Un plan court permet de démarrer.',
        estimated_duration_minutes: 25,
      },
      message: 'Rends la première étape très facile.',
    },
  };
  const response = await send(
    requestBody,
    {},
    '/functions/v1/ai-gateway/decompose-action',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    operation: 'decompose_action',
    result: decomposeResult,
  });
  assert.deepEqual(contextCalls, [['user-access-token', projectId, stepId]]);
  assert.equal(calls.length, 1);
  const providerBody = JSON.parse(calls[0].options.body);
  assert.equal(providerBody.model, 'openai/gpt-oss-20b');
  assert.equal(providerBody.max_completion_tokens, 800);
  assert.deepEqual(providerBody.response_format, { type: 'json_object' });
  const prompt = providerBody.messages[1].content;
  assert.match(prompt, /Créer un portfolio/);
  assert.match(prompt, /Préparer une première version/);
  assert.match(prompt, /Rédiger le plan initial/);
  assert.match(prompt, /Rends la première étape très facile/);
  for (const privateValue of [projectId, stepId, 'user-1', 'decompose_action']) {
    assert.equal(JSON.stringify(providerBody).includes(privateValue), false);
  }

  // Same user gets cached response; second user triggers a new provider call.
  await send(requestBody, {}, '/functions/v1/ai-gateway/decompose-action');
  assert.equal(calls.length, 1);
  state.userId = 'user-2';
  await send(requestBody, {}, '/functions/v1/ai-gateway/decompose-action');
  assert.equal(calls.length, 2);
});

test('decompose-action rejects invalid input, forbidden fields, and invalid or active contexts before provider use', async () => {
  const { calls, contextCalls, send, state } = setup();
  const validAction = {
    title: 'Rédiger le plan initial',
    description: '',
    completion_criteria: 'Un plan court est prêt.',
    estimated_duration_minutes: 20,
  };
  const validInput = {
    project_id: '123e4567-e89b-12d3-a456-426614174000',
    step_id: '123e4567-e89b-12d3-a456-426614174001',
    action: validAction,
  };
  const invalidPayloads = [
    {},
    { input: { ...validInput, project_id: 'not-a-uuid' } },
    { input: { ...validInput, step_id: 'not-a-uuid' } },
    { input: { project_id: validInput.project_id, step_id: validInput.step_id } },
    { input: { ...validInput, action: { ...validAction, title: ' ' } } },
    { input: { ...validInput, action: { ...validAction, title: 'x'.repeat(301) } } },
    { input: { ...validInput, action: { ...validAction, description: 'x'.repeat(1_201) } } },
    { input: { ...validInput, action: { ...validAction, description: null } } },
    { input: { ...validInput, action: { ...validAction, completion_criteria: ' ' } } },
    { input: { ...validInput, action: { ...validAction, completion_criteria: 'x'.repeat(1_201) } } },
    { input: { ...validInput, action: { ...validAction, estimated_duration_minutes: 0 } } },
    { input: { ...validInput, action: { ...validAction, estimated_duration_minutes: 1.5 } } },
    { input: { ...validInput, action: { ...validAction, estimated_duration_minutes: null } } },
    { input: { ...validInput, action: { ...validAction, weight: 1 } } },
    { input: { ...validInput, action: { ...validAction, status: 'Active' } } },
    { input: { ...validInput, action: { ...validAction, position: 0 } } },
    { input: { ...validInput, action: { ...validAction, id: 'db-id' } } },
    { input: { ...validInput, message: 'x'.repeat(4_001) } },
    { input: { ...validInput, history: [] } },
    { input: { ...validInput, operation: 'decompose_action' } },
    { input: { ...validInput, prompt: 'forbidden' } },
    { input: { ...validInput, model: 'forbidden' } },
    { input: { ...validInput, provider: 'forbidden' } },
    { input: { ...validInput, budget: 800 } },
    { input: { ...validInput, user_id: 'user-1' } },
    { input: validInput, operation: 'decompose_action' },
    { input: validInput, extra: true },
  ];
  for (const body of invalidPayloads) {
    const response = await send(body, {}, '/functions/v1/ai-gateway/decompose-action');
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_request');
  }
  assert.equal(contextCalls.length, 0);
  assert.equal(calls.length, 0);

  state.contextResult = { status: 'invalid_context' };
  const invalidContext = await send(
    { input: { ...validInput, message: '' } },
    {},
    '/functions/v1/ai-gateway/decompose-action',
  );
  assert.equal(invalidContext.status, 404);
  assert.equal((await invalidContext.json()).error.code, 'invalid_context');
  assert.equal(calls.length, 0);

  state.contextResult = { status: 'active_action_exists' };
  const activeResponse = await send(
    { input: validInput },
    {},
    '/functions/v1/ai-gateway/decompose-action',
  );
  assert.equal(activeResponse.status, 409);
  assert.equal((await activeResponse.json()).error.code, 'active_action_exists');
  assert.equal(calls.length, 0);
});

test('decompose-action provider output enforces 2 to 4 actions and strict fields', async () => {
  const validAction = {
    title: 'Action 1',
    description: '',
    completion_criteria: 'Critère 1',
  };
  const validRequestBody = {
    input: {
      project_id: '123e4567-e89b-12d3-a456-426614174000',
      step_id: '123e4567-e89b-12d3-a456-426614174001',
      action: validAction,
    },
  };

  // null proposal and 4 actions are both valid
  for (const validResult of [
    { assistant_message: 'Aucune décomposition utile.', proposal: null },
    {
      assistant_message: 'Quatre sous-actions.',
      proposal: {
        actions: [1, 2, 3, 4].map((n) => ({
          title: `Sous-action ${n}`,
          description: '',
          completion_criteria: `Critère ${n}`,
          estimated_duration_minutes: 5 * n,
        })),
      },
    },
  ]) {
    const okGateway = setup({
      provider: async () => Response.json({
        choices: [{ message: { content: JSON.stringify(validResult) } }],
      }),
    });
    const okResponse = await okGateway.send(
      validRequestBody,
      {},
      '/functions/v1/ai-gateway/decompose-action',
    );
    assert.equal(okResponse.status, 200);
    assert.deepEqual(await okResponse.json(), {
      operation: 'decompose_action',
      result: validResult,
    });
  }

  const invalidResults = [
    { assistant_message: ' ', proposal: null },
    { assistant_message: 'Vide', proposal: { actions: [] } },
    { assistant_message: 'Une seule', proposal: { actions: [validAction] } },
    {
      assistant_message: 'Trop',
      proposal: {
        actions: [1, 2, 3, 4, 5].map((n) => ({
          ...validAction,
          title: `Action ${n}`,
        })),
      },
    },
    {
      assistant_message: 'Champ interdit',
      proposal: {
        actions: [validAction, { ...validAction, weight: 1 }],
      },
    },
    {
      assistant_message: 'Statut interdit',
      proposal: {
        actions: [validAction, { ...validAction, status: 'Active' }],
      },
    },
    {
      assistant_message: 'Position interdite',
      proposal: {
        actions: [validAction, { ...validAction, position: 0 }],
      },
    },
    {
      assistant_message: 'ID interdit',
      proposal: {
        actions: [validAction, { ...validAction, id: 'db-id' }],
      },
    },
    {
      assistant_message: 'Titre vide',
      proposal: {
        actions: [validAction, { ...validAction, title: ' ' }],
      },
    },
    {
      assistant_message: 'Durée invalide',
      proposal: {
        actions: [validAction, { ...validAction, estimated_duration_minutes: 0 }],
      },
    },
  ];
  for (const result of invalidResults) {
    const malformed = setup({
      provider: async () => Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      }),
    });
    const response = await malformed.send(
      validRequestBody,
      {},
      '/functions/v1/ai-gateway/decompose-action',
    );
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error.code, 'provider_error');
  }
});

test('unknown paths and suffixes are rejected before authentication or provider use', async () => {
  let authenticationCalls = 0;
  const { calls, send } = setup({
    authenticate: async () => {
      authenticationCalls += 1;
      return { id: 'user-1' };
    },
  });
  for (const route of [
    '/functions/v1/ai-gateway',
    '/functions/v1/ai-gateway/unknown',
    '/functions/v1/ai-gateway/project-intake/',
    '/functions/v1/ai-gateway/roadmap-proposal/extra',
    '/functions/v1/ai-gateway/next-action/extra',
    '/functions/v1/ai-gateway/replace-action/extra',
    '/functions/v1/ai-gateway/decompose-action/extra',
    '/other/project-intake',
  ]) {
    const response = await send(validRequest, {}, route);
    assert.equal(response.status, 404);
    assert.deepEqual((await response.json()).error.code, 'route_not_found');
  }
  assert.equal(authenticationCalls, 0);
  assert.equal(calls.length, 0);
});

test('Supabase verifies JWTs and the testable logic has no Deno or jsr dependencies', () => {
  const config = readFileSync(path.resolve('supabase/config.toml'), 'utf8');
  const wrapper = readFileSync(
    path.resolve('supabase/functions/ai-gateway/index.ts'),
    'utf8',
  );
  assert.match(config, /\[functions\.ai-gateway\]\s*verify_jwt = true/);
  assert.doesNotMatch(source, /\bDeno\b|jsr:/);
  assert.match(wrapper, /Deno\.serve\(handler\)/);
});
