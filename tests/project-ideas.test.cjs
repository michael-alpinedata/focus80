const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const stepsSource = readFileSync(path.resolve('lib/project-steps.ts'), 'utf8');
const stepsJs = ts.transpileModule(stepsSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const stepsLoaded = { exports: {} };
new Function('require', 'module', 'exports', stepsJs)(
  (specifier) => require(specifier),
  stepsLoaded,
  stepsLoaded.exports,
);

const ideasSource = readFileSync(path.resolve('lib/project-ideas.ts'), 'utf8');
const ideasJs = ts.transpileModule(ideasSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', ideasJs.outputText)(
    (specifier) => {
      if (specifier === './project-steps') return stepsLoaded.exports;
      return require(specifier);
    },
    loaded,
    loaded.exports,
  );
  loaded.exports.clearProjectIdeasStore();
  return loaded.exports;
}

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const stepCurrentId = '123e4567-e89b-12d3-a456-426614174001';
const stepDoneId = '123e4567-e89b-12d3-a456-426614174002';
const ideaUuid = '123e4567-e89b-12d3-a456-426614174010';

test('captureQuickIdea validates trimmed non-empty text, stores En attente, and never invokes AI or project tables', async () => {
  const mod = loadModule();
  let aiCalled = false;
  const touchedTables = [];
  const client = {
    from(table) {
      touchedTables.push(table);
      throw new Error('Could not find the table public.project_ideas in the schema cache');
    },
    functions: {
      async invoke() {
        aiCalled = true;
        return { data: null, error: null };
      },
    },
  };

  for (const blank of ['', '   ', '\n\t']) {
    await assert.rejects(
      mod.captureQuickIdea(client, projectId, blank),
      /saisir une idée/i,
    );
  }

  const saved = await mod.captureQuickIdea(
    client,
    projectId,
    '  Ajouter une FAQ claire  ',
  );
  assert.equal(saved.content, 'Ajouter une FAQ claire');
  assert.equal(saved.status, 'En attente');
  assert.equal(saved.integrated_step_id, null);
  assert.equal(aiCalled, false);
  assert.equal(touchedTables.includes('project_steps'), false);
  assert.equal(touchedTables.includes('project_actions'), false);

  const pending = await mod.loadProjectIdeas(client, projectId, 'En attente');
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, saved.id);
});

test('integrateIdeaIntoStep attaches to non-completed existing step or creates À venir step, and sidelineIdea preserves history', async () => {
  const mod = loadModule();
  const steps = [
    {
      id: stepCurrentId,
      project_id: projectId,
      name: 'Construire',
      description: '',
      milestone_date: null,
      status: 'En cours',
      position: 0,
    },
    {
      id: stepDoneId,
      project_id: projectId,
      name: 'Cadrer',
      description: '',
      milestone_date: null,
      status: 'Terminée',
      position: 1,
    },
  ];
  let createdStepCounter = 0;
  const client = {
    from(table) {
      if (table === 'project_ideas') {
        throw new Error('relation "public.project_ideas" does not exist');
      }
      assert.equal(table, 'project_steps');
      const filters = {};
      let pendingInsert = null;
      const query = {
        select() {
          return query;
        },
        eq(field, value) {
          filters[field] = value;
          return query;
        },
        insert(value) {
          pendingInsert = value;
          return query;
        },
        async maybeSingle() {
          return {
            data:
              steps.find(
                (s) => s.id === filters.id && s.project_id === filters.project_id,
              ) ?? null,
            error: null,
          };
        },
        async single() {
          createdStepCounter += 1;
          const row = {
            id: `new-step-${createdStepCounter}`,
            ...pendingInsert,
            position: steps.length,
          };
          steps.push(row);
          return { data: row, error: null };
        },
      };
      return query;
    },
  };

  const idea1 = await mod.captureQuickIdea(client, projectId, 'Idée existante');
  const idea2 = await mod.captureQuickIdea(client, projectId, 'Idée nouvelle étape');
  const idea3 = await mod.captureQuickIdea(client, projectId, 'Idée hors sujet');

  // Cannot integrate into a Terminée step
  await assert.rejects(
    mod.integrateIdeaIntoStep(client, projectId, idea1.id, {
      type: 'existing_step',
      stepId: stepDoneId,
    }),
    /en cours ou à venir/i,
  );

  // Integrate into existing En cours step
  const res1 = await mod.integrateIdeaIntoStep(client, projectId, idea1.id, {
    type: 'existing_step',
    stepId: stepCurrentId,
  });
  assert.equal(res1.idea.status, 'Intégrée');
  assert.equal(res1.idea.integrated_step_id, stepCurrentId);

  // Integrate into new À venir step
  const res2 = await mod.integrateIdeaIntoStep(client, projectId, idea2.id, {
    type: 'new_step',
    name: 'Préparer les tests',
    description: 'Couvrir les cas limites',
  });
  assert.equal(res2.createdStep.status, 'À venir');
  assert.equal(res2.idea.status, 'Intégrée');
  assert.equal(res2.idea.integrated_step_id, res2.createdStep.id);

  // Sideline idea
  const sidelined = await mod.sidelineIdea(client, projectId, idea3.id);
  assert.equal(sidelined.status, 'Mise de côté');
  assert.equal(sidelined.integrated_step_id, null);
  assert.equal(steps.length, 3);
});

test('requestIdeaReview and requestReexamineIdea validate contract, handle fallback, and surface errors', async () => {
  const mod = loadModule();
  await assert.rejects(
    mod.requestIdeaReview({}, 'bad-project', ideaUuid),
    /invalide/i,
  );

  const invokeCalls = [];
  const client = {
    functions: {
      async invoke(route, options) {
        invokeCalls.push([route, options]);
        if (route === 'ai-gateway/review-idea') {
          return {
            data: {
              operation: 'review_idea',
              result: {
                assistant_message: 'Cette idée enrichit l’étape en cours.',
                recommendation: {
                  decision: 'existing_step',
                  reason: 'Pertinent immédiatement.',
                  target_step_id: stepCurrentId,
                  target_step_name: 'Construire',
                },
              },
            },
            error: null,
          };
        }
        return {
          data: {
            operation: 'reexamine_idea',
            result: {
              assistant_message: 'Toujours utile à garder de côté pour plus tard.',
              recommendation: {
                decision: 'keep_sidelined',
                reason: 'Éviter la dispersion actuelle.',
              },
            },
          },
          error: null,
        };
      },
    },
  };

  const review = await mod.requestIdeaReview(
    client,
    projectId,
    ideaUuid,
    '  Précision  ',
  );
  assert.equal(invokeCalls[0][0], 'ai-gateway/review-idea');
  assert.deepEqual(invokeCalls[0][1], {
    body: {
      input: {
        project_id: projectId,
        idea_id: ideaUuid,
        message: 'Précision',
      },
    },
  });
  assert.equal(review.recommendation.decision, 'existing_step');
  assert.equal(review.recommendation.target_step_id, stepCurrentId);

  const reexam = await mod.requestReexamineIdea(client, projectId, ideaUuid);
  assert.equal(invokeCalls[1][0], 'ai-gateway/reexamine-idea');
  assert.equal(reexam.recommendation.decision, 'sideline');

  // 404 fallback
  const fallbackClient = {
    functions: {
      async invoke() {
        return { data: null, error: { status: 404, message: 'Not Found' } };
      },
    },
  };
  const fallbackReview = await mod.requestIdeaReview(
    fallbackClient,
    projectId,
    ideaUuid,
  );
  assert.equal(fallbackReview.recommendation.decision, 'new_step');

  // Gateway error surfaces cleanly
  const failingClient = {
    functions: {
      async invoke() {
        return { data: null, error: new Error('500 Server Error') };
      },
    },
  };
  await assert.rejects(
    mod.requestReexamineIdea(failingClient, projectId, ideaUuid),
    /indisponible/i,
  );
});
