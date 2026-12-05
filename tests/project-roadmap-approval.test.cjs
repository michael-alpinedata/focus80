const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function loadTypeScript(file, dependencies = {}) {
  const source = readFileSync(path.resolve(file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    name => dependencies[name] ?? require(name),
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

const projectSteps = loadTypeScript('lib/project-steps.ts');
const projectActions = loadTypeScript('lib/project-actions.ts');
const stepProposal = steps => ({
  assistant_message: 'Vérifiez ces étapes proposées.',
  proposal: { steps },
});
const firstProposal = stepProposal([
  { name: 'Préparer', description: 'Définir un premier objectif.', milestone_date: null },
  { name: 'Réaliser', description: '', milestone_date: '2027-01-31' },
]);
const reworkedProposal = stepProposal([
  { name: 'Essayer', description: 'Tester une version limitée.', milestone_date: null },
  { name: 'Partager', description: 'Recueillir un retour.', milestone_date: '2027-03-01' },
]);

function createClient({ failInsertNumber, initialSteps = [], activeAction = null } = {}) {
  const rows = initialSteps.slice();
  const insertCalls = [];
  const actionInsertCalls = [];
  const actions = activeAction ? [activeAction] : [];
  let nextId = 1;
  let failedInsert = false;
  const client = {
    from(table) {
      let pendingInsert;
      const filters = {};
      const query = {
        insert(value) {
          pendingInsert = value;
          if (table === 'project_steps') insertCalls.push(value);
          else actionInsertCalls.push(value);
          return query;
        },
        update() {
          return query;
        },
        select() {
          return query;
        },
        eq(field, value) {
          filters[field] = value;
          return query;
        },
        async single() {
          if (table === 'project_actions') {
            const row = {
              id: `action-${nextId++}`,
              ...pendingInsert,
              status: 'Active',
              weight: 1,
              completed_at: null,
            };
            actions.push(row);
            return { data: row, error: null };
          }
          if (
            !failedInsert &&
            failInsertNumber !== undefined &&
            insertCalls.length === failInsertNumber
          ) {
            failedInsert = true;
            return { data: null, error: { message: 'simulated insert failure' } };
          }
          const row = {
            ...pendingInsert,
            id: `step-${nextId++}`,
            position: rows.length,
          };
          rows.push(row);
          return { data: row, error: null };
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
              data: rows.find(row =>
                row.id === filters.id &&
                row.project_id === filters.project_id &&
                row.status === filters.status,
              ) ?? null,
              error: null,
            };
          }
          return { data: null, error: null };
        },
        async order() {
          return {
            data: rows
              .filter(row => row.project_id === filters.project_id)
              .slice()
              .sort((left, right) => left.position - right.position),
            error: null,
          };
        },
      };
      assert.ok(['project_steps', 'project_actions'].includes(table));
      return query;
    },
    async rpc(name) {
      if (name === 'project_step_progress') return { data: 0, error: null };
      return { data: null, error: null };
    },
  };
  return { actions, actionInsertCalls, client, insertCalls, rows };
}

function createRenderer(proposals = [], databaseOptions = {}) {
  const state = [];
  let stateIndex = 0;
  const effects = [];
  let effectRegistered = false;
  const requestCalls = [];
  const nextActionCalls = [];
  const nextActionProposals = (databaseOptions.nextActionProposals ?? []).slice();
  const db = createClient(databaseOptions);
  const native = Object.fromEntries([
    'ActivityIndicator',
    'Pressable',
    'ScrollView',
    'Text',
    'TextInput',
    'View',
  ].map(name => [name, name]));
  native.StyleSheet = { create: styles => styles };
  const component = loadTypeScript('components/ProjectRoadmap.tsx', {
    react: {
      useCallback: callback => callback,
      useEffect: effect => {
        if (!effectRegistered) {
          effects.push(effect);
          effectRegistered = true;
        }
      },
      useState: initial => {
        const index = stateIndex++;
        if (state[index] === undefined) state[index] = initial;
        return [
          state[index],
          value => {
            state[index] = typeof value === 'function'
              ? value(state[index])
              : value;
          },
        ];
      },
    },
    'react-native': native,
    '../lib/project-roadmap-ai': {
      requestRoadmapProposal: async (...args) => {
        requestCalls.push(args);
        const next = proposals.shift();
        if (!next) throw new Error('No test proposal configured.');
        return next;
      },
    },
    '../lib/project-actions-ai': {
      requestNextActionProposal: async (...args) => {
        nextActionCalls.push(args);
        const next = nextActionProposals.shift();
        if (!next) throw new Error('No test next-action proposal configured.');
        return next;
      },
    },
    '../lib/project-actions': projectActions,
    '../lib/project-steps': projectSteps,
    '../lib/project-ideas': {
      loadProjectIdeas: async () => [],
    },
    '../lib/project-progress': {
      loadCombinedProjectProgress: async () => 0,
    },
    '../lib/project-roadmap-extensions': {
      isProjectLongInterruptionEligible: () => false,
    },
    './IdeaReviewPanel': { default: 'IdeaReviewPanel' },
    './ProjectClosurePanel': { default: 'ProjectClosurePanel' },
    './ProjectDeadlinesAndRevisionPanel': { default: 'ProjectDeadlinesAndRevisionPanel' },
    './ProjectHistoryPanel': { default: 'ProjectHistoryPanel' },
    './ProjectReprisePanel': { default: 'ProjectReprisePanel' },
    './WorkSessionScreen': { default: 'WorkSessionScreen' },
    'react/jsx-runtime': {
      jsx: (type, props, key) => ({ type, props: { ...props, key } }),
      jsxs: (type, props, key) => ({ type, props: { ...props, key } }),
    },
  });
  const render = () => {
    stateIndex = 0;
    return component.default({
      client: db.client,
      projectId: databaseOptions.projectId ?? 'project-1',
      projectTitle: 'Créer un portfolio',
      projectDescription: 'Mettre en ligne une première sélection de travaux.',
    });
  };
  return { db, effects, nextActionCalls, render, requestCalls };
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (tree === null || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return text(node.props?.children);
}

function button(tree, label) {
  return nodes(tree).find(
    node => node.type === 'Pressable' && text(node).trim() === label,
  );
}

function input(tree, label) {
  return nodes(tree).find(
    node => node.type === 'TextInput' && node.props.accessibilityLabel === label,
  );
}

async function settle() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

async function mount(renderer) {
  renderer.render();
  renderer.effects[0]();
  await settle();
}

test('proposal review and full rework make no writes until explicit approval', async () => {
  const renderer = createRenderer([firstProposal, reworkedProposal]);
  await mount(renderer);
  let tree = renderer.render();
  assert.ok(text(tree).includes('Aucune étape pour le moment.'));
  assert.ok(button(tree, 'Ajouter une étape'));
  button(tree, 'Proposer un parcours initial avec l’IA').props.onPress();
  tree = renderer.render();
  const request = input(tree, 'Consignes pour le parcours');
  assert.match(request.props.value, /Créer un portfolio/);
  assert.match(request.props.value, /première sélection/);
  await button(tree, 'Demander une proposition').props.onPress();
  await settle();
  tree = renderer.render();

  assert.ok(text(tree).includes('Vérifiez la proposition avant de l’enregistrer'));
  assert.ok(input(tree, 'Nom de l’étape proposée 1'));
  assert.equal(renderer.db.insertCalls.length, 0);

  input(tree, 'Jalon de l’étape proposée 2').props.onChangeText('2027-02-30');
  tree = renderer.render();
  await button(tree, 'Approuver et enregistrer tout le parcours').props.onPress();
  await settle();
  tree = renderer.render();
  assert.equal(renderer.db.insertCalls.length, 0);
  assert.ok(text(tree).includes('Vérifiez la proposition avant de l’enregistrer'));

  input(tree, 'Jalon de l’étape proposée 2').props.onChangeText('2027-01-31');
  tree = renderer.render();
  input(tree, 'Nom de l’étape proposée 1').props.onChangeText('Préparer autrement');
  tree = renderer.render();
  assert.equal(input(tree, 'Nom de l’étape proposée 1').props.value, 'Préparer autrement');
  input(tree, 'Consignes de retravail du parcours').props.onChangeText('Remplacer par des étapes plus courtes.');
  tree = renderer.render();
  await button(tree, 'Retravailler toute la proposition').props.onPress();
  await settle();
  tree = renderer.render();

  assert.ok(input(tree, 'Nom de l’étape proposée 1'));
  assert.equal(input(tree, 'Nom de l’étape proposée 1').props.value, 'Essayer');
  assert.equal(renderer.db.insertCalls.length, 0);
  assert.deepEqual(renderer.requestCalls[0].slice(1, 3), [
    'project-1',
    renderer.requestCalls[0][2],
  ]);
  assert.match(renderer.requestCalls[0][2], /Créer un portfolio/);
  assert.deepEqual(renderer.requestCalls[1][3], [
    { role: 'user', content: renderer.requestCalls[0][2] },
    { role: 'assistant', content: firstProposal.assistant_message },
    {
      role: 'assistant',
      content: 'Parcours proposé : 1. Préparer autrement — Définir un premier objectif.; 2. Réaliser (2027-01-31)',
    },
  ]);

  await button(tree, 'Approuver et enregistrer tout le parcours').props.onPress();
  await settle();
  tree = renderer.render();
  assert.deepEqual(renderer.db.insertCalls.map(step => ({
    name: step.name,
    description: step.description,
    milestone_date: step.milestone_date,
    status: step.status,
    weight: step.weight,
  })), [
    {
      name: 'Essayer',
      description: 'Tester une version limitée.',
      milestone_date: null,
      status: 'En cours',
      weight: 1,
    },
    {
      name: 'Partager',
      description: 'Recueillir un retour.',
      milestone_date: '2027-03-01',
      status: 'À venir',
      weight: 1,
    },
  ]);
  assert.deepEqual(renderer.db.rows.map(step => step.position), [0, 1]);
  assert.deepEqual(renderer.db.rows.map(step => step.status), ['En cours', 'À venir']);
  assert.ok(text(tree).includes('Essayer — En cours'));
  assert.ok(text(tree).includes('Partager — À venir'));
  assert.equal(renderer.db.rows.some(step => Object.hasOwn(step, 'weight')), true);
  assert.equal(
    renderer.db.rows.every(step => step.weight === 1),
    true,
  );
  assert.equal(text(tree).includes('weight'), false);
  assert.equal(renderer.requestCalls.length, 2);
});

test('declining a proposal does not write steps and empty manual roadmap remains usable', async () => {
  const renderer = createRenderer([firstProposal]);
  await mount(renderer);
  let tree = renderer.render();
  assert.ok(button(tree, 'Ajouter une étape'));
  assert.ok(button(tree, 'Proposer un parcours initial avec l’IA'));

  button(tree, 'Proposer un parcours initial avec l’IA').props.onPress();
  tree = renderer.render();
  await button(tree, 'Demander une proposition').props.onPress();
  await settle();
  tree = renderer.render();
  await button(tree, 'Refuser la proposition').props.onPress();
  tree = renderer.render();
  assert.equal(renderer.db.insertCalls.length, 0);
  assert.ok(button(tree, 'Ajouter une étape'));
  assert.ok(text(tree).includes('Aucune étape pour le moment.'));

  button(tree, 'Ajouter une étape').props.onPress();
  tree = renderer.render();
  input(tree, 'Nom de l’étape').props.onChangeText('Étape manuelle');
  tree = renderer.render();
  await button(tree, 'Enregistrer l’étape').props.onPress();
  await settle();
  assert.equal(renderer.db.insertCalls.length, 1);
  assert.equal(renderer.db.insertCalls[0].name, 'Étape manuelle');
  assert.equal(Object.hasOwn(renderer.db.insertCalls[0], 'weight'), false);
});

test('partial approval retries the saved prefix once and keeps review locked until complete', async () => {
  const renderer = createRenderer([firstProposal], { failInsertNumber: 2 });
  await mount(renderer);
  let tree = renderer.render();
  button(tree, 'Proposer un parcours initial avec l’IA').props.onPress();
  tree = renderer.render();
  await button(tree, 'Demander une proposition').props.onPress();
  await settle();
  tree = renderer.render();

  input(tree, 'Consignes de retravail du parcours').props.onChangeText('Change the roadmap.');
  tree = renderer.render();
  await button(tree, 'Approuver et enregistrer tout le parcours').props.onPress();
  await settle();
  tree = renderer.render();

  assert.ok(text(tree).includes('Vérifiez la proposition avant de l’enregistrer'));
  assert.ok(text(tree).includes('Impossible d’enregistrer le parcours.'));
  assert.equal(renderer.db.rows.length, 1);
  assert.equal(renderer.db.rows[0].name, 'Préparer');
  assert.equal(renderer.db.rows[0].weight, 1);
  assert.ok(button(tree, 'Reprendre l’enregistrement du parcours'), text(tree));
  assert.equal(button(tree, 'Reprendre l’enregistrement du parcours').props.disabled, false);
  assert.equal(button(tree, 'Retravailler toute la proposition').props.disabled, true);
  assert.equal(button(tree, 'Refuser la proposition').props.disabled, true);
  assert.equal(input(tree, 'Nom de l’étape proposée 1').props.editable, false);
  assert.equal(renderer.requestCalls.length, 1);

  await button(tree, 'Reprendre l’enregistrement du parcours').props.onPress();
  await settle();
  tree = renderer.render();

  assert.equal(renderer.db.rows.length, 2);
  assert.deepEqual(renderer.db.rows.map(step => ({
    name: step.name,
    description: step.description,
    milestone_date: step.milestone_date,
    position: step.position,
    status: step.status,
    weight: step.weight,
  })), [
    {
      name: 'Préparer',
      description: 'Définir un premier objectif.',
      milestone_date: null,
      position: 0,
      status: 'En cours',
      weight: 1,
    },
    {
      name: 'Réaliser',
      description: '',
      milestone_date: '2027-01-31',
      position: 1,
      status: 'À venir',
      weight: 1,
    },
  ]);
  assert.equal(renderer.db.insertCalls.length, 3);
  assert.equal(text(tree).includes('Vérifiez la proposition avant de l’enregistrer'), false);
  assert.equal(button(tree, 'Proposer un parcours initial avec l’IA'), undefined);
  assert.ok(text(tree).includes('Préparer — En cours'));
  assert.ok(text(tree).includes('Réaliser — À venir'));
  assert.equal(renderer.requestCalls.length, 1);
});

test('next-action proposal is tied to the sole current step and persists only after confirmation', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const renderer = createRenderer([], {
    projectId,
    initialSteps: [{
      id: stepId,
      project_id: projectId,
      name: 'Préparer',
      description: 'Rassembler quelques réalisations.',
      milestone_date: null,
      status: 'En cours',
      position: 0,
    }],
    nextActionProposals: [{
      assistant_message: 'Commencez par une première version simple.',
      proposal: {
        title: 'Rédiger le plan initial',
        description: '',
        completion_criteria: 'Un plan court permet de commencer.',
        estimated_duration_minutes: 20,
      },
    }],
  });
  await mount(renderer);
  let tree = renderer.render();
  assert.ok(button(tree, 'Proposer la prochaine action'));
  await button(tree, 'Proposer la prochaine action').props.onPress();
  await settle();
  tree = renderer.render();

  assert.equal(renderer.nextActionCalls.length, 1);
  assert.equal(renderer.nextActionCalls[0][1], projectId);
  assert.equal(renderer.nextActionCalls[0][2], stepId);
  assert.equal(renderer.db.actionInsertCalls.length, 0);
  assert.ok(text(tree).includes('Rédiger le plan initial'));
  assert.ok(button(tree, 'Confirmer la prochaine action'));

  await button(tree, 'Confirmer la prochaine action').props.onPress();
  await settle();
  tree = renderer.render();
  assert.equal(renderer.db.actionInsertCalls.length, 1);
  assert.deepEqual(renderer.db.actionInsertCalls[0], {
    project_id: projectId,
    step_id: stepId,
    title: 'Rédiger le plan initial',
    description: '',
    completion_criteria: 'Un plan court permet de commencer.',
    estimated_duration_minutes: 20,
  });
  assert.equal(renderer.db.actions[0].weight, 1);
  assert.equal(renderer.db.actions[0].status, 'Active');
  assert.equal(renderer.db.actions[0].completed_at, null);
  assert.ok(text(tree).includes('Action actuelle'));
  assert.equal(button(tree, 'Proposer la prochaine action'), undefined);
  const renderedText = nodes(tree).filter(node => node.type === 'Text').map(text).join(' ');
  assert.doesNotMatch(renderedText, /weight|status|position|action-\d/i);
});

test('an existing active action is displayed without requesting or inserting another', async () => {
  const projectId = '123e4567-e89b-12d3-a456-426614174000';
  const stepId = '123e4567-e89b-12d3-a456-426614174001';
  const renderer = createRenderer([], {
    projectId,
    activeAction: {
      id: 'existing-action',
      project_id: projectId,
      step_id: stepId,
      title: 'Action existante',
      description: 'Description existante.',
      completion_criteria: 'Un résultat suffisant est visible.',
      estimated_duration_minutes: null,
      status: 'Active',
      weight: 5,
      completed_at: null,
    },
  });
  await mount(renderer);
  const tree = renderer.render();
  assert.ok(text(tree).includes('Action existante'));
  assert.equal(button(tree, 'Proposer la prochaine action'), undefined);
  assert.equal(renderer.nextActionCalls.length, 0);
  assert.equal(renderer.db.actionInsertCalls.length, 0);
});

test('next-action request is unavailable when there is no unique En cours step', async () => {
  const renderer = createRenderer([], {
    initialSteps: [
      { id: 'step-1', project_id: 'project-1', name: 'Terminé', description: '', status: 'Terminée', position: 0 },
      { id: 'step-2', project_id: 'project-1', name: 'À venir', description: '', status: 'À venir', position: 1 },
    ],
  });
  await mount(renderer);
  const tree = renderer.render();
  assert.equal(button(tree, 'Proposer la prochaine action'), undefined);
  assert.equal(renderer.nextActionCalls.length, 0);
});
