const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function transpile(filePath) {
  const source = readFileSync(path.resolve(filePath), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
}

const projectStepsJs = transpile('lib/project-steps.ts');
const projectIdeasJs = transpile('lib/project-ideas.ts');
const panelJs = transpile('components/IdeaReviewPanel.tsx');

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const stepDoneId = '123e4567-e89b-12d3-a456-426614174001';
const stepCurrentId = '123e4567-e89b-12d3-a456-426614174002';
const idea1Id = '123e4567-e89b-12d3-a456-426614174011';
const idea2Id = '123e4567-e89b-12d3-a456-426614174012';
const ideaArchivedId = '123e4567-e89b-12d3-a456-426614174013';

const defaultSteps = [
  {
    id: stepDoneId,
    project_id: projectId,
    name: 'Étape terminée',
    description: '',
    milestone_date: null,
    status: 'Terminée',
    position: 0,
  },
  {
    id: stepCurrentId,
    project_id: projectId,
    name: 'Étape en cours',
    description: '',
    milestone_date: null,
    status: 'En cours',
    position: 1,
  },
];

function createHarness({
  initialIdeas = [],
  steps = defaultSteps,
  initialTab = 'pending',
  proactiveCandidate = null,
  reviewBehavior,
  reexamineBehavior,
} = {}) {
  const state = [];
  let stateIndex = 0;
  const effects = [];
  let ideas = initialIdeas.map((item) => ({ ...item }));
  let stepRows = steps.map((item) => ({ ...item }));
  let stepCounter = 0;

  const calls = {
    review: [],
    reexamine: [],
    integrate: [],
    sideline: [],
    onIdeasChanged: 0,
    onStepsChanged: 0,
    onClose: 0,
  };

  const stepsMod = { exports: {} };
  new Function('require', 'module', 'exports', projectStepsJs)(
    (spec) => require(spec),
    stepsMod,
    stepsMod.exports,
  );

  const client = {
    from(table) {
      if (table === 'project_ideas') {
        throw new Error('Could not find the table public.project_ideas');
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
              stepRows.find(
                (s) => s.id === filters.id && s.project_id === filters.project_id,
              ) ?? null,
            error: null,
          };
        },
        async single() {
          stepCounter += 1;
          const row = {
            id: `created-step-${stepCounter}`,
            ...pendingInsert,
            position: stepRows.length,
          };
          stepRows.push(row);
          return { data: row, error: null };
        },
      };
      return query;
    },
  };

  const ideasMod = { exports: {} };
  new Function('require', 'module', 'exports', projectIdeasJs)(
    (spec) => {
      if (spec === './project-steps') return stepsMod.exports;
      return require(spec);
    },
    ideasMod,
    ideasMod.exports,
  );
  ideasMod.exports.clearProjectIdeasStore();

  const react = {
    useEffect(fn) {
      effects.push(fn);
    },
    useState(initial) {
      const idx = stateIndex++;
      if (state[idx] === undefined) {
        state[idx] = typeof initial === 'function' ? initial() : initial;
      }
      return [
        state[idx],
        (value) => {
          state[idx] = typeof value === 'function' ? value(state[idx]) : value;
        },
      ];
    },
  };

  const native = Object.fromEntries(
    ['Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map((name) => [
      name,
      name,
    ]),
  );
  native.StyleSheet = { create: (styles) => styles };

  const panelMod = { exports: {} };
  new Function('require', 'module', 'exports', panelJs)(
    (spec) => {
      if (spec === 'react') return react;
      if (spec === 'react/jsx-runtime') {
        return {
          jsx: (type, props, key) => ({ type, props: { ...props, key } }),
          jsxs: (type, props, key) => ({ type, props: { ...props, key } }),
        };
      }
      if (spec === 'react-native') return native;
      if (spec === '../lib/project-ideas') {
        return {
          ...ideasMod.exports,
          loadProjectIdeas: async () => ideas.map((item) => ({ ...item })),
          integrateIdeaIntoStep: async (_c, pid, iid, target) => {
            calls.integrate.push([pid, iid, target]);
            let createdStep;
            let stepIdTarget = target.type === 'existing_step' ? target.stepId : null;
            if (target.type === 'new_step') {
              createdStep = await stepsMod.exports.saveProjectStep(client, {
                project_id: pid,
                name: target.name,
                description: target.description ?? '',
                milestone_date: null,
                status: 'À venir',
              });
              stepIdTarget = createdStep.id;
            } else {
              const step = stepRows.find((s) => s.id === stepIdTarget);
              if (!step || step.status === 'Terminée') {
                throw new Error('Étape invalide');
              }
            }
            ideas = ideas.map((item) =>
              item.id === iid
                ? { ...item, status: 'Intégrée', integrated_step_id: stepIdTarget }
                : item,
            );
            return {
              idea: ideas.find((item) => item.id === iid),
              ...(createdStep ? { createdStep } : {}),
            };
          },
          sidelineIdea: async (_c, pid, iid) => {
            calls.sideline.push([pid, iid]);
            ideas = ideas.map((item) =>
              item.id === iid
                ? { ...item, status: 'Mise de côté', integrated_step_id: null }
                : item,
            );
            return ideas.find((item) => item.id === iid);
          },
          requestIdeaReview: async (...args) => {
            calls.review.push(args);
            if (reviewBehavior) return reviewBehavior(...args);
            return {
              assistant_message: 'Proposition de tri.',
              recommendation: {
                decision: 'existing_step',
                reason: 'Utile pour l’étape en cours.',
                target_step_id: stepCurrentId,
              },
            };
          },
          requestReexamineIdea: async (...args) => {
            calls.reexamine.push(args);
            if (reexamineBehavior) return reexamineBehavior(...args);
            return {
              assistant_message: 'Toujours pertinent de laisser de côté.',
              recommendation: {
                decision: 'sideline',
                reason: 'Garder le cap sur l’étape en cours.',
              },
            };
          },
        };
      }
      return require(spec);
    },
    panelMod,
    panelMod.exports,
  );

  const render = () => {
    stateIndex = 0;
    effects.length = 0;
    return panelMod.exports.default({
      client,
      projectId,
      steps: stepRows,
      initialTab,
      proactiveCandidate,
      onIdeasChanged: async () => {
        calls.onIdeasChanged += 1;
      },
      onStepsChanged: async () => {
        calls.onStepsChanged += 1;
      },
      onClose: () => {
        calls.onClose += 1;
      },
    });
  };

  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await new Promise((r) => setImmediate(r));
  };

  const mount = async () => {
    render();
    for (const eff of effects) eff();
    await settle();
    return render();
  };

  return {
    calls,
    mount,
    render,
    settle,
    getIdeas: () => ideas,
    getSteps: () => stepRows,
  };
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (tree === null || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return text(node.props?.children);
}

function findButton(tree, label) {
  const btn = nodes(tree).find(
    (n) => n.type === 'Pressable' && text(n).trim() === label,
  );
  assert.ok(btn, `Expected button "${label}" in:\n${text(tree)}`);
  return btn;
}

function findInput(tree, label) {
  const input = nodes(tree).find(
    (n) => n.type === 'TextInput' && n.props?.accessibilityLabel === label,
  );
  assert.ok(input, `Expected input "${label}"`);
  return input;
}

test('#19 shows one pending idea at a time, requires explicit confirmation, and supports all 3 triage paths', async () => {
  const harness = createHarness({
    initialIdeas: [
      {
        id: idea1Id,
        project_id: projectId,
        content: 'Première idée à trier',
        status: 'En attente',
        integrated_step_id: null,
        created_at: '2026-12-05T09:00:00Z',
        updated_at: '2026-12-05T09:00:00Z',
      },
      {
        id: idea2Id,
        project_id: projectId,
        content: 'Deuxième idée suivante',
        status: 'En attente',
        integrated_step_id: null,
        created_at: '2026-12-05T09:05:00Z',
        updated_at: '2026-12-05T09:05:00Z',
      },
    ],
  });

  let tree = await harness.mount();
  // Only the first pending idea is displayed; Terminée step is excluded from choices
  assert.ok(text(tree).includes('Idée en attente (1 sur 2)'));
  assert.ok(text(tree).includes('Première idée à trier'));
  assert.equal(text(tree).includes('Deuxième idée suivante'), false);
  assert.equal(text(tree).includes('Étape terminée'), false);

  // AI review never persists before confirmation
  findButton(tree, 'Analyser avec l’IA').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Recommandation IA'));
  assert.equal(harness.calls.integrate.length, 0);
  assert.equal(harness.calls.sideline.length, 0);

  // User confirms integration into existing step -> advances to second idea
  findButton(tree, 'Confirmer l’intégration dans cette étape').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.equal(harness.calls.integrate.length, 1);
  assert.ok(text(tree).includes('Idée en attente (1 sur 1)'));
  assert.ok(text(tree).includes('Deuxième idée suivante'));

  // Switch second idea to new À venir step and confirm
  findButton(tree, 'Nouvelle étape').props.onPress();
  tree = harness.render();
  findInput(tree, 'Nom de la nouvelle étape pour cette idée').props.onChangeText(
    'Nouvelle étape créée',
  );
  tree = harness.render();
  findButton(tree, 'Confirmer la nouvelle étape et intégrer').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.equal(harness.calls.onStepsChanged, 1);
  assert.equal(harness.getSteps()[2].status, 'À venir');
  assert.ok(text(tree).includes('Aucune idée en attente pour ce projet.'));
});

test('#19 AI error displays retry and allows manual sideline fallback without data loss', async () => {
  const harness = createHarness({
    initialIdeas: [
      {
        id: idea1Id,
        project_id: projectId,
        content: 'Idée avec panne IA',
        status: 'En attente',
        integrated_step_id: null,
        created_at: '2026-12-05T09:00:00Z',
        updated_at: '2026-12-05T09:00:00Z',
      },
    ],
    reviewBehavior: async () => {
      throw new Error('Passerelle IA indisponible.');
    },
  });

  let tree = await harness.mount();
  findButton(tree, 'Analyser avec l’IA').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Passerelle IA indisponible.'));
  findButton(tree, 'Réessayer l’analyse');

  // Manual sideline fallback works cleanly
  findButton(tree, 'Mettre de côté').props.onPress();
  tree = harness.render();
  findButton(tree, 'Confirmer la mise de côté').props.onPress();
  await harness.settle();
  assert.equal(harness.calls.sideline.length, 1);
  assert.equal(harness.getIdeas()[0].status, 'Mise de côté');
});

test('#40 supports manual and proactive archived idea reexamination with explicit confirmation', async () => {
  const archivedIdea = {
    id: ideaArchivedId,
    project_id: projectId,
    content: 'Idée mise de côté',
    status: 'Mise de côté',
    integrated_step_id: null,
    created_at: '2026-12-05T08:00:00Z',
    updated_at: '2026-12-05T08:30:00Z',
  };

  // Manual inspection & ignoring reexamination keeps idea intact
  const manualHarness = createHarness({
    initialTab: 'archived',
    initialIdeas: [archivedIdea],
  });
  let tree = await manualHarness.mount();
  assert.ok(text(tree).includes('Idée mise de côté'));
  findButton(tree, 'Réexaminer').props.onPress();
  tree = manualHarness.render();
  findButton(tree, 'Demander le réexamen IA').props.onPress();
  await manualHarness.settle();
  tree = manualHarness.render();
  assert.equal(manualHarness.calls.reexamine.length, 1);
  assert.equal(manualHarness.calls.integrate.length, 0);

  findButton(tree, 'Ignorer le réexamen').props.onPress();
  tree = manualHarness.render();
  assert.equal(manualHarness.getIdeas()[0].status, 'Mise de côté');

  // Proactive candidate surfaces 1 idea and reintegrates only on confirmation
  const proactiveHarness = createHarness({
    initialTab: 'archived',
    initialIdeas: [archivedIdea],
    proactiveCandidate: archivedIdea,
    reexamineBehavior: async () => ({
      assistant_message: 'C’est le bon moment pour la réintégrer.',
      recommendation: {
        decision: 'existing_step',
        reason: 'S’aligne avec l’étape en cours.',
        target_step_id: stepCurrentId,
      },
    }),
  });
  let proTree = await proactiveHarness.mount();
  assert.ok(text(proTree).includes('Réexamen d’une idée mise de côté'));
  findButton(proTree, 'Demander le réexamen IA').props.onPress();
  await proactiveHarness.settle();
  proTree = proactiveHarness.render();
  assert.equal(proactiveHarness.calls.integrate.length, 0);

  findButton(
    proTree,
    'Confirmer la réintégration dans cette étape',
  ).props.onPress();
  await proactiveHarness.settle();
  assert.equal(proactiveHarness.calls.integrate.length, 1);
  assert.equal(proactiveHarness.getIdeas()[0].status, 'Intégrée');
});
