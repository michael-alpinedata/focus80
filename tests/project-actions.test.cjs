const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-actions.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  () => ({}),
  loaded,
  loaded.exports,
);
const {
  confirmNextProjectAction,
  createManualProjectAction,
  loadActiveProjectAction,
  refuseNextProjectAction,
} = loaded.exports;

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const stepId = '123e4567-e89b-12d3-a456-426614174001';
const proposal = {
  title: 'Rédiger le plan initial',
  description: '',
  completion_criteria: 'Un plan court est prêt à être utilisé.',
  estimated_duration_minutes: 20,
};

function createDatabase({
  activeAction = null,
  steps = [],
  insertError = null,
  concurrentAction = null,
} = {}) {
  const calls = [];
  const actions = [activeAction].filter(Boolean);
  let nextId = 1;
  const client = {
    from(table) {
      let filters = {};
      let pendingInsert;
      const query = {
        select(fields) {
          calls.push(['select', table, fields]);
          return query;
        },
        eq(field, value) {
          filters[field] = value;
          calls.push(['eq', table, field, value]);
          return query;
        },
        insert(value) {
          pendingInsert = value;
          calls.push(['insert', table, value]);
          return query;
        },
        async maybeSingle() {
          if (table === 'project_actions') {
            return {
              data: actions.find(action =>
                action.project_id === filters.project_id &&
                action.status === filters.status,
              ) ?? null,
              error: null,
            };
          }
          if (table === 'project_steps') {
            return {
              data: steps.find(step =>
                step.id === filters.id &&
                step.project_id === filters.project_id &&
                (!filters.status || step.status === filters.status),
              ) ?? null,
              error: null,
            };
          }
          throw new Error(`Unexpected table ${table}`);
        },
        async single() {
          if (insertError) {
            if (concurrentAction) actions.push(concurrentAction);
            return { data: null, error: insertError };
          }
          const row = {
            id: `action-${nextId++}`,
            status: 'Active',
            weight: 1,
            completed_at: null,
            ...pendingInsert,
          };
          actions.push(row);
          return { data: row, error: null };
        },
      };
      return query;
    },
  };
  return { actions, calls, client };
}

test('confirmation inserts exactly one action bound to the selected current same-project step', async () => {
  const database = createDatabase({
    steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
  });
  const action = await confirmNextProjectAction(
    database.client,
    projectId,
    stepId,
    proposal,
  );
  const insertCalls = database.calls.filter(call => call[0] === 'insert');
  assert.equal(insertCalls.length, 1);
  assert.deepEqual(insertCalls[0][2], {
    project_id: projectId,
    step_id: stepId,
    title: proposal.title,
    description: '',
    completion_criteria: proposal.completion_criteria,
    estimated_duration_minutes: 20,
  });
  assert.equal(action.project_id, projectId);
  assert.equal(action.step_id, stepId);
  assert.equal(database.actions.length, 1);
  assert.equal(database.actions[0].status, 'Active');
  assert.equal(database.actions[0].weight, 1);
  assert.equal(database.actions[0].completed_at, null);
});

test('confirmation reuses an existing active project action without step lookup or insertion', async () => {
  const existingAction = {
    id: 'existing-action',
    project_id: projectId,
    step_id: stepId,
    title: 'Action déjà active',
    description: '',
    completion_criteria: 'Un résultat suffisant est visible.',
    estimated_duration_minutes: null,
    status: 'Active',
    weight: 7,
    completed_at: null,
  };
  const database = createDatabase({
    activeAction: existingAction,
    steps: [],
  });
  const action = await confirmNextProjectAction(
    database.client,
    projectId,
    stepId,
    proposal,
  );
  assert.equal(action.id, existingAction.id);
  assert.equal(database.calls.some(call => call[0] === 'insert'), false);
  assert.equal(database.calls.some(call =>
    call[0] === 'select' &&
    call[1] === 'project_steps',
  ), false);
});

test('confirmation rejects an absent, foreign-project, or non-current step before insert', async () => {
  for (const step of [
    null,
    { id: stepId, project_id: '123e4567-e89b-12d3-a456-426614174099', status: 'En cours' },
    { id: stepId, project_id: projectId, status: 'À venir' },
  ]) {
    const database = createDatabase({ steps: step ? [step] : [] });
    await assert.rejects(
      confirmNextProjectAction(database.client, projectId, stepId, proposal),
      /étape en cours/i,
    );
    assert.equal(database.calls.some(call => call[0] === 'insert'), false);
  }
});

test('action persistence rejects invalid or expanded proposals', async () => {
  for (const invalid of [
    { ...proposal, title: ' ' },
    { ...proposal, completion_criteria: ' ' },
    { ...proposal, estimated_duration_minutes: 0 },
    { ...proposal, estimated_duration_minutes: 2.5 },
    { ...proposal, weight: 1 },
    { ...proposal, status: 'Active' },
    { ...proposal, id: 'database-id' },
  ]) {
    const database = createDatabase({
      steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
    });
    await assert.rejects(
      confirmNextProjectAction(database.client, projectId, stepId, invalid),
      /invalide/i,
    );
    assert.equal(database.calls.length, 0);
  }
});

test('refusing a proposal stores its displayed fields with null or trimmed reason and schema defaults', async () => {
  for (const [reason, expectedReason] of [
    [undefined, null],
    ['', null],
    ['   ', null],
    ['  Pas le bon moment.  ', 'Pas le bon moment.'],
  ]) {
    const database = createDatabase({
      steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
    });
    const modifiedProposal = {
      ...proposal,
      title: 'Titre modifié',
      description: 'Description modifiée',
    };
    const action = await refuseNextProjectAction(
      database.client,
      projectId,
      stepId,
      modifiedProposal,
      reason,
    );
    const insert = database.calls.find(call => call[0] === 'insert');
    assert.deepEqual(insert[2], {
      project_id: projectId,
      step_id: stepId,
      title: 'Titre modifié',
      description: 'Description modifiée',
      completion_criteria: proposal.completion_criteria,
      estimated_duration_minutes: 20,
      status: 'Refusée',
      rejection_reason: expectedReason,
      completed_at: null,
    });
    assert.equal(action.title, 'Titre modifié');
    assert.equal(database.actions[0].status, 'Refusée');
    assert.equal(database.actions[0].weight, 1);
    assert.equal(database.actions[0].completed_at, null);
  }
});

test('repeated refusals preserve prior history and an existing active action is never modified', async () => {
  const database = createDatabase({
    steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
  });
  await refuseNextProjectAction(database.client, projectId, stepId, proposal);
  await refuseNextProjectAction(database.client, projectId, stepId, {
    ...proposal,
    title: 'Proposition suivante',
  }, 'Trop ambitieux');
  assert.equal(database.actions.length, 2);
  assert.deepEqual(database.actions.map(action => action.status), ['Refusée', 'Refusée']);
  assert.equal(database.actions[0].title, proposal.title);
  assert.equal(database.actions[1].rejection_reason, 'Trop ambitieux');

  const activeAction = {
    id: 'existing-action',
    project_id: projectId,
    step_id: stepId,
    title: 'Action active inchangée',
    description: 'Description',
    completion_criteria: 'Critère',
    estimated_duration_minutes: null,
    status: 'Active',
  };
  const activeDatabase = createDatabase({
    activeAction,
    steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
  });
  await assert.rejects(
    refuseNextProjectAction(activeDatabase.client, projectId, stepId, proposal),
    /déjà active/i,
  );
  assert.equal(activeDatabase.calls.some(call => call[0] === 'insert'), false);
  assert.equal(activeAction.title, 'Action active inchangée');
});

test('active action lookup is scoped by project and hidden defaults remain schema-owned', async () => {
  const database = createDatabase({
    activeAction: {
      id: 'existing-action',
      project_id: projectId,
      step_id: stepId,
      title: 'Action',
      description: '',
      completion_criteria: 'Terminé à 80 %.',
      estimated_duration_minutes: null,
      status: 'Active',
    },
  });
  const action = await loadActiveProjectAction(database.client, projectId);
  assert.equal(action.project_id, projectId);
  assert.ok(database.calls.some(call =>
    call[0] === 'eq' &&
    call[1] === 'project_actions' &&
    call[2] === 'project_id' &&
    call[3] === projectId,
  ));

  const migration = readFileSync(
    path.resolve('supabase/migrations/20261201190000_create_project_actions.sql'),
    'utf8',
  );
  assert.match(migration, /weight numeric not null default 1/i);
  assert.match(migration, /status text not null default 'Active'/i);
  assert.match(migration, /completed_at timestamptz/i);
  assert.match(migration, /project_actions_one_active_per_project_idx/i);
  assert.match(migration, /project_actions_step_project_fkey/i);
  assert.match(migration, /completion_criteria text not null/i);
});

test('manual action persists only contract fields and attaches to a current or future same-project step', async () => {
  for (const status of ['En cours', 'À venir']) {
    const database = createDatabase({
      steps: [{ id: stepId, project_id: projectId, status }],
    });
    const action = await createManualProjectAction(
      database.client,
      projectId,
      stepId,
      {
        title: '  Action manuelle  ',
        description: '',
        completion_criteria: '  Résultat terminé.  ',
        weight: 99,
        status: 'Terminée',
      },
    );
    const insert = database.calls.find(call => call[0] === 'insert');
    assert.deepEqual(insert[2], {
      project_id: projectId,
      step_id: stepId,
      title: 'Action manuelle',
      description: '',
      completion_criteria: 'Résultat terminé.',
      estimated_duration_minutes: null,
    });
    assert.equal(database.actions[0].status, 'Active');
    assert.equal(database.actions[0].weight, 1);
    assert.equal(database.actions[0].completed_at, null);
  }
});

test('manual action rejects invalid IDs, empty title or DoD, and missing, foreign, or completed steps before insert', async () => {
  for (const invalid of [
    { project: 'not-a-uuid', step: stepId, input: { title: 'Action', completion_criteria: 'Fini' } },
    { project: projectId, step: 'not-a-uuid', input: { title: 'Action', completion_criteria: 'Fini' } },
    { project: projectId, step: stepId, input: { title: '   ', completion_criteria: 'Fini' } },
    { project: projectId, step: stepId, input: { title: 'Action', completion_criteria: '   ' } },
  ]) {
    const database = createDatabase({
      steps: [{ id: stepId, project_id: projectId, status: 'En cours' }],
    });
    await assert.rejects(
      createManualProjectAction(
        database.client,
        invalid.project,
        invalid.step,
        invalid.input,
      ),
      /invalide/i,
    );
    assert.equal(database.calls.length, 0);
  }

  for (const step of [
    null,
    { id: stepId, project_id: '123e4567-e89b-12d3-a456-426614174099', status: 'En cours' },
    { id: stepId, project_id: projectId, status: 'Terminée' },
  ]) {
    const database = createDatabase({ steps: step ? [step] : [] });
    await assert.rejects(
      createManualProjectAction(database.client, projectId, stepId, {
        title: 'Action',
        completion_criteria: 'Fini',
      }),
      /étape en cours ou à venir/i,
    );
    assert.equal(database.calls.some(call => call[0] === 'insert'), false);
  }
});

test('manual action reuses an existing or concurrently inserted active action without duplicating it', async () => {
  const existingAction = {
    id: 'existing-action',
    project_id: projectId,
    step_id: stepId,
    title: 'Action déjà active',
    description: 'Ne pas modifier',
    completion_criteria: 'Déjà défini.',
    estimated_duration_minutes: null,
    status: 'Active',
  };
  const input = { title: 'Autre action', completion_criteria: 'Terminé' };
  const existingDatabase = createDatabase({ activeAction: existingAction });
  assert.equal(
    (await createManualProjectAction(existingDatabase.client, projectId, stepId, input)).id,
    existingAction.id,
  );
  assert.equal(existingDatabase.calls.some(call => call[0] === 'insert'), false);

  const concurrentDatabase = createDatabase({
    steps: [{ id: stepId, project_id: projectId, status: 'À venir' }],
    insertError: { code: '23505' },
    concurrentAction: existingAction,
  });
  assert.equal(
    (await createManualProjectAction(concurrentDatabase.client, projectId, stepId, input)).id,
    existingAction.id,
  );
  assert.equal(concurrentDatabase.calls.filter(call => call[0] === 'insert').length, 1);
});
