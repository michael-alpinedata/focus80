const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/work-sessions.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => require(specifier),
    loaded,
    loaded.exports,
  );
  loaded.exports.clearWorkSessionStore();
  return loaded.exports;
}

const projectA = '123e4567-e89b-12d3-a456-426614174000';
const projectB = '123e4567-e89b-12d3-a456-426614174099';
const stepId = '123e4567-e89b-12d3-a456-426614174001';
const actionA = '123e4567-e89b-12d3-a456-426614174002';
const actionB = '123e4567-e89b-12d3-a456-426614174003';

test('duration resolution defaults to 15 and validation rejects zero, negative, or non-integer values', () => {
  const mod = loadModule();
  assert.equal(mod.resolveSessionDurationMinutes(null), 15);
  assert.equal(mod.resolveSessionDurationMinutes(undefined), 15);
  assert.equal(mod.resolveSessionDurationMinutes(25), 25);

  assert.deepEqual(mod.validateSessionDuration(20), { valid: true, minutes: 20 });
  assert.deepEqual(mod.validateSessionDuration(' 15 '), {
    valid: true,
    minutes: 15,
  });

  for (const invalid of [0, -5, 2.5, '0', '-3', '12.5', '', '  ', 'abc']) {
    const result = mod.validateSessionDuration(invalid);
    assert.equal(result.valid, false);
    assert.match(result.error, /entier positif/i);
  }
});

test('start, pause, resume, resume later, and project-switch persist substeps and elapsed time without touching project tables', async () => {
  const mod = loadModule();
  const touchedTables = [];
  const client = {
    from(table) {
      touchedTables.push(table);
      throw new Error('Could not find the table public.work_sessions in the schema cache');
    },
  };

  const sessionA = await mod.startWorkSession(client, {
    projectId: projectA,
    actionId: actionA,
    durationMinutes: 20,
    substeps: [
      { id: 's1', title: '  Ouvrir le fichier  ', completed: false },
      { id: 's2', title: 'Rédiger le plan', completed: true },
    ],
  });
  assert.equal(sessionA.status, 'active');
  assert.equal(sessionA.planned_duration_minutes, 20);
  assert.equal(sessionA.remaining_seconds, 1200);
  assert.deepEqual(sessionA.substeps, [
    { id: 's1', title: 'Ouvrir le fichier', completed: false },
    { id: 's2', title: 'Rédiger le plan', completed: true },
  ]);
  assert.equal(touchedTables.includes('project_steps'), false);
  assert.equal(touchedTables.includes('project_actions'), false);

  const pausedA = await mod.saveWorkSessionProgress(
    client,
    {
      ...sessionA,
      elapsed_seconds: 300,
      remaining_seconds: 900,
      substeps: [
        { id: 's1', title: 'Ouvrir le fichier', completed: true },
        { id: 's2', title: 'Rédiger le plan', completed: true },
      ],
    },
    'project_switch',
  );
  assert.equal(pausedA.status, 'paused');
  assert.equal(pausedA.elapsed_seconds, 300);
  assert.equal(pausedA.remaining_seconds, 900);

  // Start another session on project B independently
  const sessionB = await mod.startWorkSession(client, {
    projectId: projectB,
    actionId: actionB,
    durationMinutes: 10,
    substeps: [{ id: 'b1', title: 'Sous-étape B', completed: false }],
  });
  assert.equal(sessionB.project_id, projectB);

  // Reloading project A restores its exact paused progress
  const reloadedA = await mod.loadSavedWorkSession(client, projectA, actionA);
  assert.ok(reloadedA);
  assert.equal(reloadedA.status, 'paused');
  assert.equal(reloadedA.elapsed_seconds, 300);
  assert.equal(reloadedA.remaining_seconds, 900);
  assert.equal(reloadedA.substeps[0].completed, true);

  // Finishing session A saves final state and does not restore as active/paused next time
  const finishedA = await mod.saveWorkSessionProgress(client, reloadedA, 'finish');
  assert.equal(finishedA.status, 'completed');
  assert.ok(finishedA.completed_at);
  assert.equal(await mod.loadSavedWorkSession(client, projectA, actionA), null);
});

test('database-backed work_sessions persistence works when table exists', async () => {
  const mod = loadModule();
  const rows = [];
  const client = {
    from(table) {
      assert.equal(table, 'work_sessions');
      const filters = {};
      let pendingInsert = null;
      let pendingUpdate = null;
      const query = {
        select() {
          return query;
        },
        eq(field, value) {
          filters[field] = value;
          return query;
        },
        in(field, values) {
          filters[field] = values;
          return query;
        },
        order() {
          return query;
        },
        limit() {
          return query;
        },
        insert(value) {
          pendingInsert = value;
          return query;
        },
        update(value) {
          pendingUpdate = value;
          return query;
        },
        async single() {
          if (pendingInsert) {
            const row = {
              id: 'db-session-1',
              ...pendingInsert,
              started_at: '2026-12-05T10:00:00Z',
              updated_at: '2026-12-05T10:00:00Z',
              paused_at: null,
              completed_at: null,
            };
            rows.push(row);
            return { data: row, error: null };
          }
          const idx = rows.findIndex(
            (r) => r.id === filters.id && r.project_id === filters.project_id,
          );
          rows[idx] = {
            ...rows[idx],
            ...pendingUpdate,
            updated_at: '2026-12-05T10:05:00Z',
          };
          return { data: rows[idx], error: null };
        },
        async maybeSingle() {
          const match = rows.find(
            (r) =>
              r.project_id === filters.project_id &&
              r.action_id === filters.action_id &&
              filters.status.includes(r.status),
          );
          return { data: match ?? null, error: null };
        },
      };
      return query;
    },
  };

  const started = await mod.startWorkSession(client, {
    projectId: projectA,
    actionId: actionA,
    durationMinutes: 15,
    substeps: [{ id: 's1', title: 'Tester DB', completed: false }],
  });
  assert.equal(started.id, 'db-session-1');

  await mod.saveWorkSessionProgress(
    client,
    { ...started, elapsed_seconds: 120, remaining_seconds: 780 },
    'resume_later',
  );

  const restored = await mod.loadSavedWorkSession(client, projectA, actionA);
  assert.ok(restored);
  assert.equal(restored.status, 'paused');
  assert.equal(restored.elapsed_seconds, 120);
  assert.equal(restored.remaining_seconds, 780);
});

test('requestTimerEndReview invokes gateway contract, falls back on 404/absent functions, and surfaces gateway errors', async () => {
  const mod = loadModule();
  const substeps = [{ id: '1', title: 'Étape 1', completed: true }];

  // Mock fallback when functions client is absent
  const fallback = await mod.requestTimerEndReview({}, {
    projectId: projectA,
    actionId: actionA,
    substeps,
  });
  assert.equal(fallback.recommendation, 'Terminer à 80 %');

  // Gateway contract
  const invokeCalls = [];
  const gatewayClient = {
    functions: {
      async invoke(route, options) {
        invokeCalls.push([route, options]);
        return {
          data: {
            operation: 'timer_review',
            result: {
              assistant_message: 'Vous pouvez continuer 10 min de plus.',
              recommendation: 'Continuer',
            },
          },
          error: null,
        };
      },
    },
  };
  const review = await mod.requestTimerEndReview(gatewayClient, {
    projectId: projectA,
    actionId: actionA,
    substeps,
    note: '  Il reste un détail  ',
  });
  assert.equal(invokeCalls.length, 1);
  assert.equal(invokeCalls[0][0], 'ai-gateway/timer-review');
  assert.deepEqual(invokeCalls[0][1], {
    body: {
      input: {
        project_id: projectA,
        action_id: actionA,
        substeps: [{ title: 'Étape 1', completed: true }],
        note: 'Il reste un détail',
      },
    },
  });
  assert.equal(review.recommendation, 'Continuer');

  // 404 route-not-deployed falls back gracefully
  const notDeployedClient = {
    functions: {
      async invoke() {
        return { data: null, error: { status: 404, message: 'Not Found' } };
      },
    },
  };
  const notDeployedResult = await mod.requestTimerEndReview(notDeployedClient, {
    projectId: projectA,
    actionId: actionA,
    substeps: [{ id: '1', title: 'Étape 1', completed: false }],
    note: 'Je suis fatigué',
  });
  assert.equal(notDeployedResult.recommendation, 'Reporter');

  // Runtime error surfaces clean French message
  const failingClient = {
    functions: {
      async invoke() {
        return { data: null, error: new Error('500 Upstream error') };
      },
    },
  };
  await assert.rejects(
    mod.requestTimerEndReview(failingClient, {
      projectId: projectA,
      actionId: actionA,
      substeps,
    }),
    /indisponible/i,
  );
});

test('requestSessionUnblock validates input, invokes gateway contract, and parses proposals cleanly', async () => {
  const mod = loadModule();
  await assert.rejects(
    mod.requestSessionUnblock({}, {
      projectId: 'bad-id',
      stepId,
      message: 'Aide',
    }),
    /invalide/i,
  );

  const invokeCalls = [];
  const gatewayClient = {
    functions: {
      async invoke(route, options) {
        invokeCalls.push([route, options]);
        return {
          data: {
            operation: 'session_unblock',
            result: {
              assistant_message: 'Voulez-vous alléger les critères de fin ?',
              quick_choices: ['Oui, simplifier', 'Non, découper en 2 petits pas'],
              proposed_substeps: ['Ouvrir la note', 'Écrire 3 puces'],
              proposed_action_adaptation: {
                title: 'Version allégée',
                description: 'Aller à l’essentiel',
                completion_criteria: 'Trois points clés rédigés.',
                estimated_duration_minutes: 10,
              },
            },
          },
          error: null,
        };
      },
    },
  };

  const result = await mod.requestSessionUnblock(gatewayClient, {
    projectId: projectA,
    stepId,
    message: 'Je bloque sur le démarrage',
    history: [{ role: 'user', content: 'Premier blocage' }],
    substeps: [{ id: 's1', title: 'Lire la consigne', completed: false }],
  });
  assert.equal(invokeCalls[0][0], 'ai-gateway/session-unblock');
  assert.deepEqual(invokeCalls[0][1].body.input.substeps, [
    { title: 'Lire la consigne', completed: false },
  ]);
  assert.equal(result.quick_choices.length, 2);
  assert.equal(result.proposed_substeps.length, 2);
  assert.equal(result.proposed_action_adaptation.title, 'Version allégée');
});
