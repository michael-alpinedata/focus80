const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadTsModule(relativePath) {
  const fullPath = path.join(__dirname, '..', relativePath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  const fn = new Function(
    'require',
    'module',
    'exports',
    transpiled.outputText,
  );
  fn(require, module, module.exports);
  return { moduleExports: module.exports, source };
}

const { moduleExports: logic, source: logicSource } = loadTsModule(
  'supabase/functions/ai-gateway/logic.ts',
);
const { moduleExports: extCtx, source: extCtxSource } = loadTsModule(
  'supabase/functions/ai-gateway/extended-context.ts',
);

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const STEP_ID = '22222222-2222-4222-8222-222222222222';
const ACTION_ID = '33333333-3333-4333-8333-333333333333';
const IDEA_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '55555555-5555-4555-8555-555555555555';

function createGatewayFixture({
  loadExtendedResult,
  providerContent,
  providerStatus = 200,
  userId = USER_ID,
} = {}) {
  const groqRequests = [];
  const contextCalls = [];
  let seq = 0;

  const gateway = logic.createAiGateway({
    authenticate: async (token) => {
      if (token === 'valid-jwt') return { id: userId };
      return null;
    },
    getApiKey: () => 'gsk_test_secret_123456',
    hash: async (value) => value,
    now: () => 1_700_000_000_000 + seq++,
    random: () => 0.1,
    sleep: async () => {},
    timeoutSignal: () => AbortSignal.timeout(10_000),
    loadExtendedContext: async (operation, token, input) => {
      contextCalls.push({ operation, token, input });
      if (typeof loadExtendedResult === 'function') {
        return loadExtendedResult(operation, token, input);
      }
      return loadExtendedResult ?? { status: 'invalid_context' };
    },
    fetch: async (_url, init) => {
      const parsedBody = JSON.parse(init.body);
      groqRequests.push(parsedBody);
      if (providerStatus !== 200) {
        return new Response('upstream error', { status: providerStatus });
      }
      const rawContent =
        typeof providerContent === 'function'
          ? providerContent(parsedBody)
          : typeof providerContent === 'string'
            ? providerContent
            : JSON.stringify(providerContent);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: rawContent } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });

  return { gateway, groqRequests, contextCalls };
}

function makeRequest(routeSlug, body, token = 'valid-jwt') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(`https://example.supabase.co/functions/v1/${routeSlug}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

test('extended context modules contain no Deno or jsr runtime imports', () => {
  assert.doesNotMatch(logicSource, /\bDeno\b|jsr:/);
  assert.doesNotMatch(extCtxSource, /\bDeno\b|jsr:/);
});

test('all 12 derived routes validate input, scrub IDs from Groq, resolve server IDs, and enforce token caps', async () => {
  const scenarios = [
    {
      route: 'ai-gateway/review-idea',
      operation: 'review_idea',
      maxTokens: 650,
      input: { project_id: PROJECT_ID, idea_id: IDEA_ID, message: 'Où la placer ?' },
      context: {
        status: 'ready',
        promptData: {
          project_title: 'Lancer Focus80',
          idea_content: 'Ajouter un mode hors ligne',
          steps: [{ name: 'Prototype', status: 'En cours' }],
        },
        resolution: { stepIdByName: { prototype: STEP_ID } },
      },
      providerJson: {
        assistant_message: 'Cette idée va bien dans Prototype.',
        recommendation: {
          decision: 'existing_step',
          reason: 'Cohérente avec la base.',
          target_step_name: 'Prototype',
          new_step: null,
        },
      },
      assertResult: (res) => {
        assert.equal(res.recommendation.target_step_id, STEP_ID);
        assert.equal(res.recommendation.target_step_name, 'Prototype');
      },
    },
    {
      route: 'ai-gateway/reexamine-idea',
      operation: 'reexamine_idea',
      maxTokens: 650,
      input: { project_id: PROJECT_ID, idea_id: IDEA_ID },
      context: {
        status: 'ready',
        promptData: { project_title: 'Lancer Focus80', idea_content: 'Export PDF', steps: [] },
        resolution: { stepIdByName: {} },
      },
      providerJson: {
        assistant_message: 'Une nouvelle étape dédiée conviendrait.',
        recommendation: {
          decision: 'new_step',
          reason: 'Sujet distinct.',
          target_step_name: null,
          new_step: { name: 'Exports', description: 'Générer un export lisible' },
        },
      },
      assertResult: (res) => {
        assert.equal(res.recommendation.decision, 'new_step');
        assert.equal(res.recommendation.new_step.name, 'Exports');
      },
    },
    {
      route: 'ai-gateway/timer-review',
      operation: 'timer_review',
      maxTokens: 650,
      input: {
        project_id: PROJECT_ID,
        action_id: ACTION_ID,
        substeps: [{ title: 'Plan', completed: true }],
        note: 'Assez complet',
      },
      context: {
        status: 'ready',
        promptData: {
          project_title: 'Lancer Focus80',
          action_title: 'Rédiger le brouillon',
          action_description: '1 page',
          completion_criteria: 'Structure lisible',
          substeps: [{ title: 'Plan', completed: true }],
          note: 'Assez complet',
        },
      },
      providerJson: {
        assistant_message: 'L’essentiel à 80 % est acquis.',
        recommendation: 'Terminer à 80 %',
      },
      assertResult: (res) => {
        assert.equal(res.recommendation, 'Terminer à 80 %');
      },
    },
    {
      route: 'ai-gateway/session-unblock',
      operation: 'session_unblock',
      maxTokens: 650,
      input: {
        project_id: PROJECT_ID,
        step_id: STEP_ID,
        message: 'Je bloque sur l’intro.',
        substeps: [{ title: 'Plan', completed: false }],
      },
      context: {
        status: 'ready',
        promptData: {
          project_title: 'Lancer Focus80',
          step_name: 'Rédaction',
          action_title: 'Écrire intro',
        },
      },
      providerJson: {
        assistant_message: 'Écris seulement 3 mots-clés.',
        quick_choices: ['3 mots-clés', 'Passer directement à la fin'],
        proposed_substeps: ['Noter 3 mots', 'Choisir 1 exemple'],
        proposed_action_adaptation: {
          title: 'Ébaucher 3 puces',
          description: 'Sans rédiger de phrases.',
          completion_criteria: '3 puces posées à 80 %.',
          estimated_duration_minutes: 10,
        },
      },
      assertResult: (res) => {
        assert.equal(res.proposed_substeps.length, 2);
        assert.equal(res.proposed_action_adaptation.title, 'Ébaucher 3 puces');
      },
    },
    {
      route: 'ai-gateway/project-recommendation',
      operation: 'project_recommendation',
      maxTokens: 650,
      input: { local_date: '2026-12-05' },
      context: {
        status: 'ready',
        promptData: { candidates: [{ candidate_index: 0, title: 'Projet Alpha' }] },
        resolution: {
          candidateMap: {
            '0': {
              project_id: PROJECT_ID,
              project_title: 'Projet Alpha',
              domain_name: 'Travail',
            },
          },
        },
      },
      providerJson: {
        assistant_message: 'Projet Alpha correspond à votre énergie du jour.',
        recommendation: {
          candidate_index: 0,
          justification: 'Énergie haute et échéance proche.',
          used_factors: ['Énergie', 'Échéance'],
        },
      },
      assertResult: (res) => {
        assert.equal(res.recommendation.project_id, PROJECT_ID);
        assert.equal(res.recommendation.domain_name, 'Travail');
      },
    },
    {
      route: 'ai-gateway/energy-adaptation',
      operation: 'energy_adaptation',
      maxTokens: 650,
      input: { local_date: '2026-12-05' },
      context: {
        status: 'ready',
        promptData: { today_check_in: { physical_energy: 2, mental_state: 'Fatigué' } },
      },
      providerJson: {
        assistant_message: 'Allégeons la séance aujourd’hui.',
        adaptation: {
          level: 'action très légère',
          workload_summary: '10 minutes simples suffisent.',
          action_nature: 'simple/mécanique',
          recommended_duration_minutes: 10,
          justification: 'Fatigue mentale signalée.',
        },
      },
      assertResult: (res) => {
        assert.equal(res.adaptation.level, 'action très légère');
        assert.equal(res.adaptation.recommended_duration_minutes, 10);
      },
    },
    {
      route: 'ai-gateway/deadline-proposal',
      operation: 'deadline_proposal',
      maxTokens: 800,
      input: { project_id: PROJECT_ID, message: 'Sans pression' },
      context: {
        status: 'ready',
        promptData: { project_title: 'Projet Alpha', open_steps: [] },
      },
      providerJson: {
        assistant_message: 'Voici des jalons respirables.',
        proposal: {
          deadline: '2026-12-30',
          step_milestones: [{ step_name: 'Prototype', milestone_date: '2026-12-15' }],
        },
      },
      assertResult: (res) => {
        assert.equal(res.proposal.deadline, '2026-12-30');
        assert.equal(res.proposal.step_milestones.length, 1);
      },
    },
    {
      route: 'ai-gateway/rest-reschedule',
      operation: 'rest_reschedule',
      maxTokens: 800,
      input: { rest_date: '2026-12-05' },
      context: {
        status: 'ready',
        promptData: { rest_date: '2026-12-05', projects: [] },
        resolution: {
          itemMap: {
            '0': {
              project_id: PROJECT_ID,
              project_title: 'Projet Alpha',
              current_deadline: '2026-12-10',
              stepMap: {
                '0': {
                  step_id: STEP_ID,
                  step_name: 'Prototype',
                  current_milestone: '2026-12-08',
                },
              },
            },
          },
        },
      },
      providerJson: {
        assistant_message: 'Reposez-vous sans culpabilité.',
        changes: [
          {
            candidate_index: 0,
            proposed_deadline: '2026-12-11',
            steps: [{ step_index: 0, proposed_milestone: '2026-12-09' }],
          },
        ],
      },
      assertResult: (res) => {
        assert.equal(res.changes[0].project_id, PROJECT_ID);
        assert.equal(res.changes[0].steps[0].step_id, STEP_ID);
        assert.equal(res.changes[0].steps[0].proposed_milestone, '2026-12-09');
      },
    },
    {
      route: 'ai-gateway/roadmap-revision',
      operation: 'roadmap_revision',
      maxTokens: 800,
      input: { project_id: PROJECT_ID, message: 'Simplifier la fin' },
      context: {
        status: 'ready',
        promptData: { project_title: 'Projet Alpha', open_steps: [] },
      },
      providerJson: {
        assistant_message: 'Voici une suite allégée.',
        proposal: {
          steps: [
            {
              action: 'update',
              target_step_name: 'Prototype',
              name: 'Prototype léger',
              description: 'Version 80 %',
              milestone_date: '2026-12-12',
            },
          ],
        },
      },
      assertResult: (res) => {
        assert.equal(res.proposal.steps[0].action, 'update');
      },
    },
    {
      route: 'ai-gateway/project-reprise',
      operation: 'project_reprise',
      maxTokens: 650,
      input: { project_id: PROJECT_ID },
      context: {
        status: 'ready',
        promptData: { project_title: 'Projet Alpha', days_since_last_activity: 14 },
      },
      providerJson: {
        assistant_message: 'Bon retour sans pression.',
        question: 'Le projet vous parle-t-il encore ?',
        quick_choices: ['Oui, un petit pas'],
        suggested_action: {
          title: 'Relire la dernière note',
          description: '5 minutes calmes.',
          completion_criteria: 'Repères retrouvés à 80 %.',
          estimated_duration_minutes: 5,
        },
      },
      assertResult: (res) => {
        assert.equal(res.suggested_action.estimated_duration_minutes, 5);
      },
    },
    {
      route: 'ai-gateway/project-closure-review',
      operation: 'project_closure_review',
      maxTokens: 650,
      input: { project_id: PROJECT_ID },
      context: {
        status: 'ready',
        promptData: { project_title: 'Projet Alpha', completion_percent: 85 },
      },
      providerJson: {
        assistant_message: 'L’objectif principal est atteint.',
        ready_to_close: true,
        suggested_adjustment_step: null,
      },
      assertResult: (res) => {
        assert.equal(res.ready_to_close, true);
      },
    },
    {
      route: 'ai-gateway/periodic-insights',
      operation: 'periodic_insights',
      maxTokens: 650,
      input: {},
      context: {
        status: 'ready',
        promptData: { completed_actions_14d: 6 },
      },
      providerJson: {
        assistant_message: 'Votre régularité progresse doucement.',
        trends: ['Sessions plus courtes et régulières'],
        facilitators: ['Démarrer à 15 min'],
        blockers: [],
        gentle_suggestions: ['Garder le check-in du matin'],
      },
      assertResult: (res) => {
        assert.equal(res.trends.length, 1);
      },
    },
  ];

  for (const sc of scenarios) {
    const { gateway, groqRequests } = createGatewayFixture({
      loadExtendedResult: sc.context,
      providerContent: sc.providerJson,
    });
    const res = await gateway(makeRequest(sc.route, { input: sc.input }));
    assert.equal(res.status, 200, `${sc.route} should return 200`);
    const body = await res.json();
    assert.equal(body.operation, sc.operation);
    sc.assertResult(body.result);

    assert.equal(groqRequests.length, 1, `${sc.route} must call Groq once`);
    assert.equal(groqRequests[0].max_completion_tokens, sc.maxTokens);
    const serialized = JSON.stringify(groqRequests[0]);
    for (const id of [PROJECT_ID, STEP_ID, ACTION_ID, IDEA_ID, USER_ID]) {
      assert.equal(
        serialized.includes(id),
        false,
        `${sc.route} must never leak ${id} to Groq`,
      );
    }
  }
});

test('extended routes reject invalid input, missing auth, invalid context, and malformed provider JSON', async () => {
  const { gateway, groqRequests, contextCalls } = createGatewayFixture({
    loadExtendedResult: { status: 'invalid_context' },
    providerContent: '{"assistant_message":"ok"}',
  });

  const badInputRes = await gateway(
    makeRequest('ai-gateway/review-idea', {
      input: { project_id: PROJECT_ID, idea_id: IDEA_ID, unexpected: true },
    }),
  );
  assert.equal(badInputRes.status, 400);
  assert.equal(contextCalls.length, 0);

  const badDateRes = await gateway(
    makeRequest('ai-gateway/rest-reschedule', {
      input: { rest_date: '2026-02-30' },
    }),
  );
  assert.equal(badDateRes.status, 400);
  assert.equal(contextCalls.length, 0);

  const unauthRes = await gateway(
    makeRequest('ai-gateway/periodic-insights', { input: {} }, 'bad-jwt'),
  );
  assert.equal(unauthRes.status, 401);
  assert.equal(contextCalls.length, 0);

  const invalidCtxRes = await gateway(
    makeRequest('ai-gateway/deadline-proposal', { input: { project_id: PROJECT_ID } }),
  );
  assert.equal(invalidCtxRes.status, 404);
  assert.equal(contextCalls.length, 1);
  assert.equal(groqRequests.length, 0);

  const shortCircuitFixture = createGatewayFixture({
    loadExtendedResult: {
      status: 'empty',
      response: {
        operation: 'energy_adaptation',
        result: { assistant_message: 'Aucun check-in', adaptation: null },
      },
    },
  });
  const emptyRes = await shortCircuitFixture.gateway(
    makeRequest('ai-gateway/energy-adaptation', { input: { local_date: '2026-12-05' } }),
  );
  assert.equal(emptyRes.status, 200);
  const emptyBody = await emptyRes.json();
  assert.equal(emptyBody.result.adaptation, null);
  assert.equal(shortCircuitFixture.groqRequests.length, 0);

  const badProviderFixture = createGatewayFixture({
    loadExtendedResult: {
      status: 'ready',
      promptData: { candidates: [] },
      resolution: { candidateMap: {} },
    },
    providerContent: {
      assistant_message: 'Choix invalide',
      recommendation: {
        candidate_index: 99,
        justification: 'Inexistant',
        used_factors: [],
      },
    },
  });
  const badProviderRes = await badProviderFixture.gateway(
    makeRequest('ai-gateway/project-recommendation', { input: {} }),
  );
  assert.equal(badProviderRes.status, 502);
});

test('extended-context loader applies caller JWT RLS, filters soft-rejected candidates, and short-circuits missing check-ins', async () => {
  const seenHeaders = [];
  const loader = extCtx.createExtendedContextLoader({
    supabaseUrl: 'https://gmsyrbxpgjvayuwdbcqt.supabase.co',
    anonKey: 'anon-key-test',
    fetch: async (url, init) => {
      const urlString = String(url);
      seenHeaders.push({ url: urlString, headers: init.headers });
      if (urlString.includes('/rest/v1/energy_check_ins')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (urlString.includes('/rest/v1/projects')) {
        return new Response(
          JSON.stringify([
            {
              id: PROJECT_ID,
              title: 'Projet Alpha',
              type: 'Avec fin',
              importance: 'Prioritaire',
              deadline: '2026-12-20',
              last_activity_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
              life_domain: { name: 'Travail' },
            },
          ]),
          { status: 200 },
        );
      }
      if (urlString.includes('/rest/v1/project_recommendation_feedback')) {
        return new Response(
          JSON.stringify([
            {
              recommended_project_id: PROJECT_ID,
              feedback_type: 'dismissed',
              reason: 'Pas envie',
              created_at: new Date(Date.now() - 60_000).toISOString(),
            },
          ]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    },
  });

  const energyEmpty = await loader('energy_adaptation', 'caller-jwt', {
    local_date: '2026-12-05',
  });
  assert.equal(energyEmpty.status, 'empty');
  assert.equal(energyEmpty.response.result.adaptation, null);
  assert.equal(seenHeaders[0].headers.Authorization, 'Bearer caller-jwt');
  assert.equal(seenHeaders[0].headers.apikey, 'anon-key-test');

  const recReady = await loader('project_recommendation', 'caller-jwt', {
    local_date: '2026-12-05',
  });
  assert.equal(recReady.status, 'ready');
  assert.equal(
    JSON.stringify(recReady.promptData).includes(PROJECT_ID),
    false,
  );
  assert.equal(recReady.promptData.candidates[0].recent_24h_refusal, true);
  assert.equal(recReady.promptData.candidates[0].refusals_14d, 1);
  assert.equal(recReady.promptData.candidates[0].domain_name, 'Travail');
  assert.equal(recReady.resolution.candidateMap['0'].project_id, PROJECT_ID);
});

test('hosted Edge Runtime paths without /functions/v1 prefix pass CORS preflight and allow x-client-info', async () => {
  const { gateway } = createGatewayFixture({
    providerContent: {
      assistant_message: 'Quel est votre objectif ?',
      proposal: null,
    },
  });

  const preflight = await gateway(
    new Request('https://ai-gateway.supabase.internal/ai-gateway/project-intake', {
      method: 'OPTIONS',
    }),
  );
  assert.equal(preflight.status, 204);
  const allowHeaders = preflight.headers.get('access-control-allow-headers') ?? '';
  assert.match(allowHeaders, /\bx-client-info\b/i);
  assert.match(allowHeaders, /\bauthorization\b/i);
  assert.match(allowHeaders, /\bapikey\b/i);

  const post = await gateway(
    new Request('https://ai-gateway.supabase.internal/ai-gateway/project-intake', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-jwt',
      },
      body: JSON.stringify({ input: { message: 'Bonjour', history: [] } }),
    }),
  );
  assert.equal(post.status, 200);

  const badSuffix = await gateway(
    new Request('https://ai-gateway.supabase.internal/ai-gateway/project-intake/extra', {
      method: 'OPTIONS',
    }),
  );
  assert.equal(badSuffix.status, 404);
});

test('Groq requests set reasoning_effort low and tolerate fenced JSON and empty optional fields', async () => {
  const { gateway, groqRequests } = createGatewayFixture({
    providerContent: () =>
      '```json\n' +
      JSON.stringify({
        assistant_message: 'Voici votre parcours.',
        proposal: {
          steps: [
            { name: 'Étape 1', milestone_date: '' },
            { name: 'Étape 2', description: null },
          ],
        },
      }) +
      '\n```',
  });

  const res = await gateway(
    makeRequest('ai-gateway/roadmap-proposal', {
      input: {
        project_id: PROJECT_ID,
        message: 'Propose un parcours.',
      },
    }),
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.result.proposal.steps, [
    { name: 'Étape 1', description: '', milestone_date: null },
    { name: 'Étape 2', description: '', milestone_date: null },
  ]);
  assert.equal(groqRequests[0].reasoning_effort, 'low');
});
