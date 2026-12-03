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

function setup(overrides = {}) {
  const calls = [];
  const state = {
    now: 1_000,
    userId: 'user-1',
    authenticate: async () => ({ id: state.userId }),
    apiKey: 'configured-server-side',
    sleep: async () => {},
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
  return { calls, handler, send, state };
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
  const { calls, handler } = setup({
    authenticate: async () => null,
  });
  const missing = await handler(
    new Request('https://example.test/functions/v1/ai-gateway/project-intake', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not-json',
    }),
  );
  assert.equal(missing.status, 401);
  assert.deepEqual((await missing.json()).error.code, 'unauthorized');
  const response = await handler(
    new Request('https://example.test/functions/v1/ai-gateway/project-intake', {
      method: 'POST',
      headers: {
        authorization: 'Bearer invalid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify(validRequest),
    }),
  );
  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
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
