const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('components/ProjectRoadmap.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const element = (type, props, key) => ({ type, props: { ...props, key } });

const currentStep = {
  id: '123e4567-e89b-12d3-a456-426614174001',
  project_id: '123e4567-e89b-12d3-a456-426614174000',
  name: 'Préparer',
  description: '',
  milestone_date: null,
  status: 'En cours',
  position: 0,
};
const proposal = {
  title: 'Rédiger le plan initial',
  description: 'Un brouillon simple',
  completion_criteria: 'Un plan court est prêt à être utilisé.',
  estimated_duration_minutes: 20,
};

function createHarness(initialOverrides = {}, behavior = {}) {
  const states = [
    [currentStep],
    62.5,
    undefined,
    '',
    '',
    '',
    'À venir',
    '',
    false,
    false,
    '',
    [],
    '',
    null,
    '',
    false,
    false,
    null,
    true,
    null,
    '',
    '',
    false,
    false,
    '',
    '',
    false,
    false,
    '',
    '',
    '',
    '',
    false,
    '',
    '',
  ];
  for (const [index, value] of Object.entries(initialOverrides)) {
    states[Number(index)] = value;
  }
  const initialized = states.map(() => true);
  let hookIndex = 0;
  const calls = { confirm: [], decompose: [], manual: [], saveStep: [], refuse: [], replace: [], completeAt80: [] };
  const action = {
    id: 'action-1',
    project_id: currentStep.project_id,
    step_id: currentStep.id,
    title: 'Action actuelle',
    description: '',
    completion_criteria: proposal.completion_criteria,
    estimated_duration_minutes: null,
  };
  const dependencies = {
    react: {
      useCallback: callback => callback,
      useEffect: () => {},
      useState: initial => {
        const index = hookIndex++;
        if (!initialized[index]) {
          states[index] = typeof initial === 'function' ? initial() : initial;
          initialized[index] = true;
        }
        return [
          states[index],
          value => {
            states[index] = typeof value === 'function' ? value(states[index]) : value;
          },
        ];
      },
    },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': Object.fromEntries([
      'ActivityIndicator',
      'Pressable',
      'ScrollView',
      'StyleSheet',
      'Text',
      'TextInput',
      'View',
    ].map(name => [
      name,
      name === 'StyleSheet' ? { create: styles => styles } : name,
    ])),
    '../lib/project-steps': {
      completeProjectStep: async () => {},
      ConfirmedStepsSaveError: class ConfirmedStepsSaveError extends Error {},
      loadProjectProgress: async () => 62.5,
      loadProjectSteps: async () => [currentStep],
      reorderProjectSteps: async () => {},
      saveConfirmedProjectSteps: async () => [currentStep],
      saveProjectStep: async (_client, step) => {
        calls.saveStep.push(step);
        return { ...currentStep, ...step, id: 'new-step' };
      },
    },
    '../lib/project-actions-ai': {
      requestDecomposeActionProposal: async (...args) => {
        calls.decompose.push(args);
        if (behavior.decompose) return behavior.decompose(...args);
        return {
          assistant_message: 'Voici des actions plus petites.',
          proposal: {
            actions: [
              {
                title: 'Sous-action 1',
                description: 'Premier petit pas',
                completion_criteria: 'Premier pas prêt.',
                estimated_duration_minutes: 10,
              },
              {
                title: 'Sous-action 2',
                description: '',
                completion_criteria: 'Deuxième pas prêt.',
              },
            ],
          },
        };
      },
      requestNextActionProposal: async () => ({
        assistant_message: '',
        proposal,
      }),
      requestReplacementActionProposal: async (...args) => {
        calls.replace.push(args);
        if (behavior.replace) return behavior.replace(...args);
        return { assistant_message: 'Voici une autre proposition.', proposal };
      },
    },
    '../lib/project-roadmap-ai': {
      requestRoadmapProposal: async () => ({ assistant_message: '', proposal: null }),
    },
    '../lib/project-actions': {
      completeProjectActionAt80: async (...args) => {
        calls.completeAt80.push(args);
        if (behavior.completeAt80) return behavior.completeAt80(...args);
        return { ...action, status: 'Terminée', completed_at: '2026-12-05T12:00:00Z' };
      },
      confirmNextProjectAction: async (...args) => {
        calls.confirm.push(args);
        return action;
      },
      createManualProjectAction: async (...args) => {
        calls.manual.push(args);
        return action;
      },
      loadActiveProjectAction: async () => (behavior.loadActive ? behavior.loadActive() : null),
      refuseNextProjectAction: async (...args) => {
        calls.refuse.push(args);
        if (behavior.refuse) return behavior.refuse(...args);
        return {};
      },
    },
    '../lib/project-ideas': {
      loadProjectIdeas: async () => (behavior.loadIdeas ? behavior.loadIdeas() : []),
    },
    '../lib/project-progress': {
      loadCombinedProjectProgress: async () => 62.5,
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
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    name => dependencies[name],
    loaded,
    loaded.exports,
  );
  const render = () => {
    hookIndex = 0;
    return loaded.exports.default({ client: {}, projectId: currentStep.project_id });
  };
  return { calls, render };
}

function textContent(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(textContent);
  return textContent(node.props?.children);
}

function findButton(tree, label) {
  const nodes = [];
  const visit = node => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node.props?.accessibilityRole === 'button' && textContent(node).join('') === label) {
      nodes.push(node);
    }
    visit(node.props?.children);
  };
  visit(tree);
  assert.equal(nodes.length, 1, `Expected one button named "${label}"`);
  return nodes[0];
}

function findInput(tree, label) {
  let found;
  const visit = node => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node.type === 'TextInput' && node.props?.accessibilityLabel === label) found = node;
    visit(node.props?.children);
  };
  visit(tree);
  assert.ok(found, `Expected input "${label}"`);
  return found;
}

test('roadmap displays rounded overall percentage and current project step status', () => {
  const harness = createHarness();
  const text = textContent(harness.render());
  const flattened = text.join('').replace(/\s+/g, ' ');
  assert.ok(flattened.includes('Progression : 63 %'));
  assert.ok(flattened.includes('Préparer — En cours'));
  assert.equal(/poids|pondér|breakdown/i.test(flattened), false);
});

test('proposal edits preserve its DoD and duration and confirm only edited title and description', async () => {
  const harness = createHarness({
    19: proposal,
    20: 'Voici la proposition.',
  });
  let tree = harness.render();
  findButton(tree, 'Modifier la proposition').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de la prochaine action').props.onChangeText('Plan retouché');
  findInput(tree, 'Description de la prochaine action (facultative)').props.onChangeText('Description ajustée');
  tree = harness.render();
  await findButton(tree, 'Confirmer la prochaine action').props.onPress();
  assert.equal(harness.calls.confirm.length, 1);
  assert.deepEqual(harness.calls.confirm[0][3], {
    ...proposal,
    title: 'Plan retouché',
    description: 'Description ajustée',
  });
});

test('cancelling proposal edits performs no action confirmation', () => {
  const harness = createHarness({ 19: proposal });
  let tree = harness.render();
  findButton(tree, 'Modifier la proposition').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de la prochaine action').props.onChangeText('Non enregistré');
  tree = harness.render();
  findButton(tree, 'Annuler la modification').props.onPress();
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.manual.length, 0);
  assert.equal(harness.calls.saveStep.length, 0);
});

test('replacement persists the edited refusal before the gateway with an optional reason', async () => {
  const harness = createHarness({
    19: proposal,
    20: 'Voici la proposition.',
  });
  let tree = harness.render();
  findButton(tree, 'Modifier la proposition').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de la prochaine action').props.onChangeText('Plan modifié');
  findInput(tree, 'Description de la prochaine action (facultative)').props.onChangeText('Description modifiée');
  findInput(tree, 'Raison du refus (facultative)').props.onChangeText('  Trop ambitieux  ');
  tree = harness.render();
  await findButton(tree, 'Remplacer cette proposition').props.onPress();
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(harness.calls.refuse[0].slice(1), [
    currentStep.project_id,
    currentStep.id,
    {
      ...proposal,
      title: 'Plan modifié',
      description: 'Description modifiée',
    },
    '  Trop ambitieux  ',
  ]);
  assert.equal(harness.calls.replace.length, 1);
  assert.deepEqual(harness.calls.replace[0].slice(1), [
    currentStep.project_id,
    currentStep.id,
  ]);
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.manual.length, 0);
  assert.equal(harness.calls.refuse[0][4], '  Trop ambitieux  ');
});

test('a failed replacement keeps the refusal, exposes retry, and only activates after explicit confirmation', async () => {
  let replacementCount = 0;
  const harness = createHarness({ 19: proposal }, {
    replace: async () => {
      replacementCount += 1;
      if (replacementCount === 1) throw new Error('Gateway indisponible.');
      return { assistant_message: 'Nouvelle proposition.', proposal: {
        ...proposal,
        title: 'Proposition de remplacement',
      } };
    },
  });
  let tree = harness.render();
  await findButton(tree, 'Remplacer cette proposition').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.equal(harness.calls.refuse.length, 1);
  assert.equal(harness.calls.replace.length, 1);
  assert.ok(textContent(tree).join(' ').includes('conservée'));
  assert.equal(harness.calls.confirm.length, 0);

  await findButton(tree, 'Réessayer le remplacement').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.equal(harness.calls.replace.length, 2);
  assert.equal(harness.calls.refuse.length, 1);
  assert.equal(harness.calls.confirm.length, 0);
  await findButton(tree, 'Confirmer la prochaine action').props.onPress();
  assert.equal(harness.calls.confirm.length, 1);
  assert.equal(harness.calls.confirm[0][3].title, 'Proposition de remplacement');
});

test('an empty replacement response states that refusal was saved and permits retry', async () => {
  const harness = createHarness({ 19: proposal }, {
    replace: async () => ({
      assistant_message: 'Aucune proposition disponible.',
      proposal: null,
    }),
  });
  let tree = harness.render();
  await findButton(tree, 'Remplacer cette proposition').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.equal(harness.calls.refuse.length, 1);
  assert.equal(harness.calls.replace.length, 1);
  assert.ok(textContent(tree).join(' ').includes('aucune nouvelle proposition'));
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.manual.length, 0);
  findButton(tree, 'Réessayer le remplacement');
});

test('manual action form accepts existing steps and requires DoD and confirmation', async () => {
  const harness = createHarness();
  let tree = harness.render();
  findButton(tree, 'Créer une action manuellement').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de l’action manuelle').props.onChangeText('  Action perso  ');
  findInput(tree, 'Description de l’action manuelle (facultative)').props.onChangeText('');
  findInput(tree, 'Critères de fin de l’action manuelle').props.onChangeText('Prêt.');
  tree = harness.render();
  findButton(tree, 'Préparer — En cours').props.onPress();
  tree = harness.render();
  await findButton(tree, 'Créer l’action manuelle').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(harness.calls.manual[0].slice(1), [
    currentStep.project_id,
    currentStep.id,
    { title: '  Action perso  ', description: '', completion_criteria: 'Prêt.' },
  ]);
  assert.equal(harness.calls.saveStep.length, 0);
});

test('cancelling a proposed new step creates neither a step nor an action', () => {
  const harness = createHarness();
  let tree = harness.render();
  findButton(tree, 'Créer une action manuellement').props.onPress();
  tree = harness.render();
  findButton(tree, 'Créer une nouvelle étape').props.onPress();
  tree = harness.render();
  findInput(tree, 'Nom de la nouvelle étape').props.onChangeText('Étape non confirmée');
  tree = harness.render();
  findButton(tree, 'Annuler').props.onPress();
  assert.equal(harness.calls.saveStep.length, 0);
  assert.equal(harness.calls.manual.length, 0);
});

test('new-step action confirmation explicitly creates the step before its attached action', async () => {
  const harness = createHarness();
  let tree = harness.render();
  findButton(tree, 'Créer une action manuellement').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de l’action manuelle').props.onChangeText('Action');
  findInput(tree, 'Critères de fin de l’action manuelle').props.onChangeText('Terminée.');
  findButton(tree, 'Créer une nouvelle étape').props.onPress();
  tree = harness.render();
  findInput(tree, 'Nom de la nouvelle étape').props.onChangeText('Nouvelle étape');
  tree = harness.render();
  await findButton(tree, 'Confirmer la nouvelle étape et créer l’action').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(harness.calls.saveStep.length, 1);
  assert.equal(harness.calls.saveStep[0].status, 'À venir');
  assert.equal(harness.calls.manual.length, 1);
  assert.equal(harness.calls.manual[0][2], 'new-step');
});

test('decompose button is hidden when an active action exists or no unique current step or proposal exists', () => {
  const activeHarness = createHarness({
    17: {
      id: 'active-1',
      project_id: currentStep.project_id,
      step_id: currentStep.id,
      title: 'Action active existante',
      description: 'Ne pas modifier',
      completion_criteria: 'Critère.',
      estimated_duration_minutes: 15,
    },
    19: proposal,
  });
  const activeText = textContent(activeHarness.render()).join(' ');
  assert.equal(activeText.includes('Décomposer davantage'), false);
  assert.ok(activeText.includes('Action active existante'));

  const noStepHarness = createHarness({ 0: [], 19: proposal });
  assert.equal(textContent(noStepHarness.render()).join(' ').includes('Décomposer davantage'), false);

  const twoStepsHarness = createHarness({
    0: [currentStep, { ...currentStep, id: 'step-2', name: 'Deuxième en cours' }],
    19: proposal,
  });
  assert.equal(textContent(twoStepsHarness.render()).join(' ').includes('Décomposer davantage'), false);

  const noProposalHarness = createHarness({ 19: null });
  assert.equal(textContent(noProposalHarness.render()).join(' ').includes('Décomposer davantage'), false);
});

test('decompose sends edited or replaced proposal without persistence and displays 2 to 4 smaller actions cleanly', async () => {
  const smallerActions = [
    {
      title: 'Ouvrir une note vide',
      description: 'Créer un fichier brouillon.',
      completion_criteria: 'Une note existe.',
      estimated_duration_minutes: 5,
    },
    {
      title: 'Lister trois sections',
      description: '',
      completion_criteria: 'Trois titres sont écrits.',
    },
    {
      title: 'Relire rapidement',
      description: 'Vérifier la cohérence.',
      completion_criteria: 'Le plan tient la route.',
      estimated_duration_minutes: 10,
    },
  ];
  const harness = createHarness({
    19: proposal,
    20: 'Voici la proposition.',
  }, {
    decompose: async () => ({
      assistant_message: 'Voici trois petites actions.',
      proposal: { actions: smallerActions },
    }),
  });
  let tree = harness.render();
  findButton(tree, 'Modifier la proposition').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de la prochaine action').props.onChangeText('Plan local ajusté');
  findInput(tree, 'Description de la prochaine action (facultative)').props.onChangeText('Description ajustée');
  tree = harness.render();

  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();

  assert.equal(harness.calls.decompose.length, 1);
  assert.deepEqual(harness.calls.decompose[0].slice(1), [
    currentStep.project_id,
    currentStep.id,
    {
      ...proposal,
      title: 'Plan local ajusté',
      description: 'Description ajustée',
    },
    undefined,
  ]);
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.refuse.length, 0);

  const flattened = textContent(tree).join(' ').replace(/\s+/g, ' ');
  assert.ok(flattened.includes('Actions plus petites proposées pour Préparer'));
  assert.ok(flattened.includes('Ouvrir une note vide'));
  assert.ok(flattened.includes('Lister trois sections'));
  assert.ok(flattened.includes('Relire rapidement'));
  assert.ok(flattened.includes('Durée estimée : 5 min'));
  assert.equal(flattened.includes('Plan local ajusté'), false);
  assert.equal(flattened.includes(currentStep.project_id), false);
  assert.equal(flattened.includes(currentStep.id), false);
  assert.equal(/\b(weight|poids|status|statut|position|Active|Refusée)\b/i.test(flattened), false);

  // Also available after replacement via #13
  const replaceHarness = createHarness({ 19: proposal }, {
    replace: async () => ({
      assistant_message: 'Proposition de remplacement.',
      proposal: { ...proposal, title: 'Action remplacée' },
    }),
  });
  tree = replaceHarness.render();
  await findButton(tree, 'Remplacer cette proposition').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = replaceHarness.render();
  findButton(tree, 'Décomposer davantage');
});

test('selecting, editing, and confirming one decomposed action persists only that action and clears the rest', async () => {
  const smallerActions = [
    {
      title: 'Petite action 1',
      description: 'Desc 1',
      completion_criteria: 'Critère 1',
      estimated_duration_minutes: 5,
    },
    {
      title: 'Petite action 2',
      description: 'Desc 2',
      completion_criteria: 'Critère 2',
      estimated_duration_minutes: 10,
    },
  ];
  const harness = createHarness({ 19: proposal }, {
    decompose: async () => ({
      assistant_message: 'Deux petites actions.',
      proposal: { actions: smallerActions },
    }),
  });
  let tree = harness.render();
  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();

  findButton(tree, 'Petite action 2').props.onPress();
  tree = harness.render();
  findButton(tree, 'Modifier la proposition').props.onPress();
  tree = harness.render();
  findInput(tree, 'Titre de l’action proposée').props.onChangeText('Petite action 2 affinée');
  findInput(tree, 'Description de l’action proposée (facultative)').props.onChangeText('Détail affiné');
  tree = harness.render();

  await findButton(tree, 'Confirmer la prochaine action').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();

  assert.equal(harness.calls.confirm.length, 1);
  assert.deepEqual(harness.calls.confirm[0].slice(1), [
    currentStep.project_id,
    currentStep.id,
    {
      ...smallerActions[1],
      title: 'Petite action 2 affinée',
      description: 'Détail affiné',
    },
  ]);
  const flattened = textContent(tree).join(' ').replace(/\s+/g, ' ');
  assert.ok(flattened.includes('Action actuelle'));
  assert.equal(flattened.includes('Petite action 1'), false);
  assert.equal(flattened.includes('Décomposer davantage'), false);
});

test('further decomposition and cancellation preserve prior state with zero persistence', async () => {
  let stepCount = 0;
  const harness = createHarness({ 19: proposal }, {
    decompose: async () => {
      stepCount += 1;
      if (stepCount === 1) {
        return {
          assistant_message: 'Niveau 1.',
          proposal: {
            actions: [
              { title: 'Niveau 1 A', description: '', completion_criteria: 'Critère A' },
              { title: 'Niveau 1 B', description: '', completion_criteria: 'Critère B' },
            ],
          },
        };
      }
      return {
        assistant_message: 'Niveau 2.',
        proposal: {
          actions: [
            { title: 'Niveau 2 A', description: '', completion_criteria: 'Critère 2A' },
            { title: 'Niveau 2 B', description: '', completion_criteria: 'Critère 2B' },
          ],
        },
      };
    },
  });
  let tree = harness.render();
  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  findButton(tree, 'Niveau 1 B').props.onPress();
  tree = harness.render();
  findInput(tree, 'Précision facultative pour décomposer').props.onChangeText('Encore plus simple');
  tree = harness.render();

  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.equal(harness.calls.decompose.length, 2);
  assert.equal(harness.calls.decompose[1][3].title, 'Niveau 1 B');
  assert.equal(harness.calls.decompose[1][4], 'Encore plus simple');
  assert.ok(textContent(tree).join(' ').includes('Niveau 2 A'));

  findButton(tree, 'Annuler la décomposition').props.onPress();
  tree = harness.render();
  assert.ok(textContent(tree).join(' ').includes('Niveau 1 A'));

  findButton(tree, 'Annuler la décomposition').props.onPress();
  tree = harness.render();
  assert.ok(textContent(tree).join(' ').includes(proposal.title));
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.refuse.length, 0);
});

test('decompose errors and null proposal keep the current proposal, allow retry, and reload on active conflict', async () => {
  let attempt = 0;
  const harness = createHarness({ 19: proposal }, {
    decompose: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('Service indisponible.');
      if (attempt === 2) return { assistant_message: 'Déjà assez petite.', proposal: null };
      return {
        assistant_message: 'Voici deux actions.',
        proposal: {
          actions: [
            { title: 'Étape A', description: '', completion_criteria: 'Fait A' },
            { title: 'Étape B', description: '', completion_criteria: 'Fait B' },
          ],
        },
      };
    },
  });

  let tree = harness.render();
  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.ok(textContent(tree).join(' ').includes('Service indisponible.'));
  assert.ok(textContent(tree).join(' ').includes(proposal.title));
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.refuse.length, 0);

  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.ok(textContent(tree).join(' ').includes('Déjà assez petite.'));
  assert.ok(textContent(tree).join(' ').includes(proposal.title));
  assert.equal(harness.calls.confirm.length, 0);
  assert.equal(harness.calls.refuse.length, 0);

  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = harness.render();
  assert.ok(textContent(tree).join(' ').includes('Étape A'));

  const conflictAction = {
    id: 'concurrent-active-1',
    project_id: currentStep.project_id,
    step_id: currentStep.id,
    title: 'Action active concurrente',
    description: '',
    completion_criteria: 'Déjà confirmée.',
    estimated_duration_minutes: null,
  };
  const conflictHarness = createHarness({ 19: proposal }, {
    decompose: async () => {
      throw new Error('Impossible de décomposer cette action.');
    },
    loadActive: async () => conflictAction,
  });
  tree = conflictHarness.render();
  await findButton(tree, 'Décomposer davantage').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = conflictHarness.render();
  const conflictText = textContent(tree).join(' ');
  assert.ok(conflictText.includes('Action actuelle'));
  assert.ok(conflictText.includes('Action active concurrente'));
  assert.equal(conflictText.includes('Impossible de décomposer'), false);
  assert.equal(conflictHarness.calls.confirm.length, 0);
});

test('active action opens WorkSessionScreen and supports quick 80% validation without auto-creating next action', async () => {
  const activeAction = {
    id: 'active-80',
    project_id: currentStep.project_id,
    step_id: currentStep.id,
    title: 'Action à valider',
    description: '',
    completion_criteria: 'Critère 80 %.',
    estimated_duration_minutes: 15,
  };
  const sessionHarness = createHarness({ 17: activeAction });
  let tree = sessionHarness.render();
  findButton(tree, 'Démarrer une session de travail').props.onPress();
  tree = sessionHarness.render();
  assert.equal(tree.type?.default ?? tree.type, 'WorkSessionScreen');

  let active = activeAction;
  const completeHarness = createHarness(
    { 17: activeAction },
    {
      loadActive: async () => active,
      completeAt80: async () => {
        active = null;
        return { ...activeAction, status: 'Terminée', completed_at: '2026-12-05T12:00:00Z' };
      },
    },
  );
  tree = completeHarness.render();
  await findButton(tree, 'Fait à 80 % — C’est suffisant !').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  tree = completeHarness.render();

  assert.equal(completeHarness.calls.completeAt80.length, 1);
  assert.equal(completeHarness.calls.confirm.length, 0);
  const flattened = textContent(tree).join(' ').replace(/\s+/g, ' ');
  assert.ok(flattened.includes('Aucune action en cours pour le moment sur cette étape'));
  findButton(tree, 'Proposer la prochaine action');
  findButton(tree, 'Créer une action manuellement');
});

test('roadmap shows completed state when all steps are Terminée and exposes IdeaReviewPanel entries outside session', () => {
  const completedHarness = createHarness({
    0: [{ ...currentStep, status: 'Terminée' }],
    1: 100,
    17: null,
  });
  let tree = completedHarness.render();
  const completedText = textContent(tree).join(' ').replace(/\s+/g, ' ');
  assert.ok(completedText.includes('Parcours d’étapes achevé'));
  assert.equal(completedText.includes('Proposer la prochaine action'), false);

  const ideasHarness = createHarness({
    45: [
      {
        id: 'idea-p1',
        project_id: currentStep.project_id,
        content: 'Idée en attente 1',
        status: 'En attente',
        integrated_step_id: null,
        created_at: '2026-12-05T10:00:00Z',
        updated_at: '2026-12-05T10:00:00Z',
      },
      {
        id: 'idea-a1',
        project_id: currentStep.project_id,
        content: 'Idée archivée 1',
        status: 'Mise de côté',
        integrated_step_id: null,
        created_at: '2026-12-05T09:00:00Z',
        updated_at: '2026-12-05T09:30:00Z',
      },
    ],
  });
  tree = ideasHarness.render();
  findButton(tree, 'Idées mises de côté (1)');
  findButton(tree, 'Examiner les idées en attente (1)').props.onPress();
  tree = ideasHarness.render();
  assert.ok(
    (function hasPanel(node) {
      if (!node || typeof node !== 'object') return false;
      if (Array.isArray(node)) return node.some(hasPanel);
      if ((node.type?.default ?? node.type) === 'IdeaReviewPanel') return true;
      return hasPanel(node.props?.children);
    })(tree),
  );
});
