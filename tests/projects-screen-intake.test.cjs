const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('components/ProjectsScreen.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

const domain = { id: 'd1', name: 'Travail', is_active: true };
const proposal = {
  title: 'Apprendre la photo',
  description: 'Pratiquer la photographie',
  type: 'À finalité',
  importance: null,
  importance_justification: null,
  deadline: '2026-12-01',
};
const existingProject = {
  id: 'p1',
  title: 'Ancien projet',
  description: 'Description',
  type: 'À finalité',
  life_domain_id: domain.id,
  importance: '2',
  deadline: null,
  status: 'Actif',
  life_domain: domain,
};

function renderScreen({ projects = [], intakeResult = null } = {}) {
  const intakeResults = Array.isArray(intakeResult)
    ? [...intakeResult]
    : [intakeResult];
  const state = [];
  let stateIndex = 0;
  const effects = [];
  const intakeCalls = [];
  const saveCalls = [];
  const react = {
    useEffect: (effect) => effects.push(effect),
    useState: (initial) => {
      const index = stateIndex++;
      if (state[index] === undefined) state[index] = initial;
      return [
        state[index],
        (value) => {
          state[index] =
            typeof value === 'function' ? value(state[index]) : value;
        },
      ];
    },
  };
  const native = {
    ActivityIndicator: 'ActivityIndicator',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  };
  const client = {};
  const dependencies = {
    react,
    'react-native': native,
    '../lib/life-domains': {
      loadLifeDomains: async () => [domain],
    },
    '../lib/projects': {
      loadProjects: async () => projects,
      resolveImportanceForSave: (existingValue, value, touched) =>
        existingValue !== undefined && !touched ? existingValue : value,
      saveProject: async (_client, input, id) => {
        saveCalls.push({ input, id });
        return {
          ...(id ? existingProject : {}),
          ...input,
          id: id ?? 'new-project',
          life_domain: domain,
        };
      },
    },
    '../lib/project-intake': {
      requestProjectIntake: async (...args) => {
        intakeCalls.push(args);
        return intakeResults.shift();
      },
    },
    '../lib/project-progress': {
      loadCombinedProjectProgress: async () => 0,
    },
    '../lib/project-recommendation': {
      loadTodayRestDay: async () => null,
      toLocalDateString: () => '2026-12-05',
    },
    '../lib/project-roadmap-extensions': {
      applyRestRescheduleSelections: async () => {},
      requestRestDayReschedule: async () => ({ assistant_message: '', changes: [] }),
    },
    '../lib/project-steps': {
      loadProjectSteps: async () => [],
    },
    './ProjectCyclesPanel': { default: 'ProjectCyclesPanel' },
    './ProjectHistoryPanel': { default: 'ProjectHistoryPanel' },
    './ProjectRoadmap': { default: 'ProjectRoadmap' },
    './VoiceAssistantBar': { default: 'VoiceAssistantBar' },
    'react/jsx-runtime': {
      jsx: (type, props, key) => ({ type, props: { ...props, key } }),
      jsxs: (type, props, key) => ({ type, props: { ...props, key } }),
    },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => dependencies[specifier] ?? require(specifier),
    loaded,
    loaded.exports,
  );
  const render = () => {
    stateIndex = 0;
    return loaded.exports.default({ client, onBack() {} });
  };
  return {
    client,
    effects,
    intakeCalls,
    render,
    saveCalls,
  };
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
    (node) => node.type === 'Pressable' && text(node).trim() === label,
  );
}

async function load(renderer) {
  renderer.render();
  renderer.effects[0]();
  await Promise.resolve();
  await Promise.resolve();
}

test('new projects are only saved after intake proposal and explicit confirmation', async () => {
  const renderer = renderScreen({
    intakeResult: [
      {
        assistant_message: 'Quelle date souhaitez-vous viser ?',
        proposal: null,
      },
      {
        assistant_message: 'Vérifiez les informations proposées.',
        proposal,
      },
    ],
  });
  await load(renderer);
  let tree = renderer.render();
  button(tree, 'Créer un projet').props.onPress();
  tree = renderer.render();

  const description = nodes(tree).find(
    (node) =>
      node.type === 'TextInput' &&
      node.props.accessibilityLabel === 'Description initiale du projet',
  );
  description.props.onChangeText('Je veux apprendre la photographie.');
  tree = renderer.render();
  await button(tree, 'Commencer le guidage').props.onPress();
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(renderer.saveCalls.length, 0);
  assert.equal(renderer.intakeCalls.length, 1);
  assert.equal(renderer.intakeCalls[0][0], renderer.client);
  tree = renderer.render();
  assert.ok(text(tree).includes('Quelle date souhaitez-vous viser ?'));
  assert.equal(
    nodes(tree).some(
      (node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Titre',
    ),
    false,
  );
  const answer = nodes(tree).find(
    (node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Votre réponse',
  );
  answer.props.onChangeText('Pas encore de date.');
  tree = renderer.render();
  await button(tree, 'Répondre').props.onPress();
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(renderer.intakeCalls.length, 2);
  assert.deepEqual(renderer.intakeCalls[1][2], [
    { role: 'user', content: 'Je veux apprendre la photographie.' },
    { role: 'assistant', content: 'Quelle date souhaitez-vous viser ?' },
  ]);
  tree = renderer.render();
  assert.ok(button(tree, 'Confirmer et créer le projet'));
  assert.ok(text(tree).includes('Secondaire'));
  assert.ok(text(tree).includes('Important'));
  assert.ok(text(tree).includes('Prioritaire'));
  assert.ok(
    nodes(tree).some(
      (node) =>
        node.type === 'TextInput' &&
        node.props.accessibilityLabel === 'Échéance (AAAA-MM-JJ)',
    ),
  );
  assert.equal(renderer.saveCalls.length, 0);

  await button(tree, 'Confirmer et créer le projet').props.onPress();
  assert.equal(renderer.saveCalls.length, 1);
  assert.equal(renderer.saveCalls[0].input.importance, '');
  assert.equal(renderer.saveCalls[0].input.deadline, '2026-12-01');
});

test('editing unrelated project fields preserves legacy importance values', async () => {
  const renderer = renderScreen({ projects: [existingProject] });
  await load(renderer);
  let tree = renderer.render();
  nodes(tree)
    .find(
      (node) =>
        node.type === 'Pressable' && text(node).includes('Ancien projet'),
    )
    .props.onPress();
  tree = renderer.render();
    button(tree, 'Modifier').props.onPress();
    tree = renderer.render();

  assert.ok(text(tree).includes('Valeur actuelle conservée sans classement : 2.'));
  await button(tree, 'Enregistrer les modifications').props.onPress();
  assert.equal(renderer.saveCalls.length, 1);
  assert.equal(renderer.saveCalls[0].input.importance, '2');
});
