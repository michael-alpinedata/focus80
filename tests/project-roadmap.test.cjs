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
  const calls = { confirm: [], manual: [], saveStep: [], refuse: [], replace: [] };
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
      confirmNextProjectAction: async (...args) => {
        calls.confirm.push(args);
        return action;
      },
      createManualProjectAction: async (...args) => {
        calls.manual.push(args);
        return action;
      },
      loadActiveProjectAction: async () => null,
      refuseNextProjectAction: async (...args) => {
        calls.refuse.push(args);
        if (behavior.refuse) return behavior.refuse(...args);
        return {};
      },
    },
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
