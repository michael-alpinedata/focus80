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

function createClient({ failInsertNumber } = {}) {
  const rows = [];
  const insertCalls = [];
  let nextId = 1;
  let failedInsert = false;
  const client = {
    from(table) {
      let pendingInsert;
      const query = {
        insert(value) {
          pendingInsert = value;
          insertCalls.push(value);
          return query;
        },
        update() {
          return query;
        },
        select() {
          return query;
        },
        eq() {
          return query;
        },
        async single() {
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
        async order() {
          return {
            data: rows
              .filter(row => row.project_id === 'project-1')
              .slice()
              .sort((left, right) => left.position - right.position),
            error: null,
          };
        },
      };
      assert.equal(table, 'project_steps');
      return query;
    },
    async rpc(name) {
      if (name === 'project_step_progress') return { data: 0, error: null };
      return { data: null, error: null };
    },
  };
  return { client, insertCalls, rows };
}

function createRenderer(proposals = [], databaseOptions = {}) {
  const state = [];
  let stateIndex = 0;
  const effects = [];
  let effectRegistered = false;
  const requestCalls = [];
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
    '../lib/project-steps': projectSteps,
    'react/jsx-runtime': {
      jsx: (type, props, key) => ({ type, props: { ...props, key } }),
      jsxs: (type, props, key) => ({ type, props: { ...props, key } }),
    },
  });
  const render = () => {
    stateIndex = 0;
    return component.default({
      client: db.client,
      projectId: 'project-1',
      projectTitle: 'Créer un portfolio',
      projectDescription: 'Mettre en ligne une première sélection de travaux.',
    });
  };
  return { db, effects, render, requestCalls };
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
