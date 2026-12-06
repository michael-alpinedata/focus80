const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SCOPE_FILES = [
  'components/ProjectRoadmap.tsx',
  'components/ProjectsScreen.tsx',
  'components/WorkSessionScreen.tsx',
];

function collectPressableElements(relPath) {
  const src = fs.readFileSync(path.resolve(relPath), 'utf8');
  const sf = ts.createSourceFile(
    relPath,
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found = [];
  function visit(node) {
    if (
      ts.isJsxOpeningElement(node) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === 'Pressable'
    ) {
      const hasStyle = node.attributes.properties.some(
        (prop) =>
          ts.isJsxAttribute(prop) &&
          ts.isIdentifier(prop.name) &&
          prop.name.text === 'style',
      );
      found.push({
        hasStyle,
        line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { src, found };
}

function loadProjectRoadmap(initialOverrides = {}, behavior = {}) {
  const source = fs.readFileSync(path.resolve('components/ProjectRoadmap.tsx'), 'utf8');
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
  const states = [
    [currentStep],
    50,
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
  const calls = { nextAction: [], replace: [], roadmap: [] };
  const dependencies = {
    react: {
      useCallback: (callback) => callback,
      useEffect: () => {},
      useState: (initial) => {
        const index = hookIndex++;
        if (!initialized[index]) {
          states[index] = typeof initial === 'function' ? initial() : initial;
          initialized[index] = true;
        }
        return [
          states[index],
          (value) => {
            states[index] = typeof value === 'function' ? value(states[index]) : value;
          },
        ];
      },
    },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': Object.fromEntries(
      ['ActivityIndicator', 'Pressable', 'ScrollView', 'StyleSheet', 'Text', 'TextInput', 'View'].map(
        (name) => [name, name === 'StyleSheet' ? { create: (s) => s } : name],
      ),
    ),
    '../lib/project-steps': {
      completeProjectStep: async () => {},
      ConfirmedStepsSaveError: class ConfirmedStepsSaveError extends Error {},
      loadProjectProgress: async () => 50,
      loadProjectSteps: async () => [currentStep],
      reorderProjectSteps: async () => {},
      saveConfirmedProjectSteps: async () => [currentStep],
      saveProjectStep: async (_client, step) => ({ ...currentStep, ...step }),
    },
    '../lib/project-actions-ai': {
      requestDecomposeActionProposal: async () => ({ assistant_message: '', proposal: { actions: [] } }),
      requestNextActionProposal: async (...args) => {
        calls.nextAction.push(args);
        return {
          assistant_message: '',
          proposal: {
            title: 'Esquisser les points clés',
            description: '',
            completion_criteria: 'Un plan simple est noté.',
            estimated_duration_minutes: 10,
          },
        };
      },
      requestReplacementActionProposal: async (...args) => {
        calls.replace.push(args);
        return {
          assistant_message: 'Autre option',
          proposal: {
            title: 'Option B',
            description: '',
            completion_criteria: 'Critère B.',
            estimated_duration_minutes: 10,
          },
        };
      },
    },
    '../lib/project-roadmap-ai': {
      requestRoadmapProposal: async (...args) => {
        calls.roadmap.push(args);
        return {
          assistant_message: 'Parcours prêt',
          proposal: {
            steps: [{ name: 'Étape 1', description: '', milestone_date: null, status: 'En cours' }],
          },
        };
      },
    },
    '../lib/project-actions': {
      completeProjectActionAt80: async () => ({}),
      confirmNextProjectAction: async () => ({}),
      createManualProjectAction: async () => ({}),
      loadActiveProjectAction: async () => null,
      refuseNextProjectAction: async () => ({}),
    },
    '../lib/project-ideas': { loadProjectIdeas: async () => [] },
    '../lib/project-progress': { loadCombinedProjectProgress: async () => 50 },
    '../lib/project-roadmap-extensions': { isProjectLongInterruptionEligible: () => false },
    './IdeaReviewPanel': { default: 'IdeaReviewPanel' },
    './ProjectClosurePanel': { default: 'ProjectClosurePanel' },
    './ProjectDeadlinesAndRevisionPanel': { default: 'ProjectDeadlinesAndRevisionPanel' },
    './ProjectHistoryPanel': { default: 'ProjectHistoryPanel' },
    './ProjectReprisePanel': { default: 'ProjectReprisePanel' },
    './WorkSessionScreen': { default: 'WorkSessionScreen' },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (name) => dependencies[name],
    loaded,
    loaded.exports,
  );
  const project = behavior.project ?? {
    id: currentStep.project_id,
    title: 'Refaire la terrasse',
    description: 'Sans stress',
    status: 'Actif',
  };
  const render = () => {
    hookIndex = 0;
    return loaded.exports.default({
      client: {},
      projectId: currentStep.project_id,
      project,
      projectTitle: project.title,
      projectDescription: project.description,
    });
  };
  return { calls, render };
}

function textContent(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(textContent);
  return textContent(node.props?.children);
}

function collectNodes(node, predicate, out = []) {
  if (node == null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((child) => collectNodes(child, predicate, out));
    return out;
  }
  if (predicate(node)) out.push(node);
  collectNodes(node.props?.children, predicate, out);
  return out;
}

function findButton(tree, label) {
  const found = collectNodes(
    tree,
    (node) => node.props?.accessibilityRole === 'button' && textContent(node).join('') === label,
  );
  assert.equal(found.length, 1, `Expected one button named "${label}"`);
  return found[0];
}

test('#101 every Pressable in ProjectRoadmap, ProjectsScreen, and WorkSessionScreen has explicit style and Calm Focus80 tokens', () => {
  for (const rel of SCOPE_FILES) {
    const { src, found } = collectPressableElements(rel);
    assert.ok(found.length > 0, `${rel} should render Pressables`);
    for (const item of found) {
      assert.equal(item.hasStyle, true, `${rel}:${item.line} has an unstyled <Pressable>`);
    }
    assert.doesNotMatch(src, /from ['"]\.\.\/lib\/theme['"]|\bPlatform\b/);
    assert.match(src, /#1B4D3E/);
    assert.match(src, /#DCE5DC/);
    assert.match(src, /#CED9D1/);
  }
  const projectsSrc = fs.readFileSync(path.resolve('components/ProjectsScreen.tsx'), 'utf8');
  assert.match(projectsSrc, /#F4F6F1/);
  assert.match(projectsSrc, /#E3EBE5/);
  assert.match(projectsSrc, /maxWidth:\s*680/);

  const sessionSrc = fs.readFileSync(path.resolve('components/WorkSessionScreen.tsx'), 'utf8');
  assert.match(sessionSrc, /#F4F6F1/);
  assert.match(sessionSrc, /tabular-nums/);
  assert.match(sessionSrc, /maxWidth:\s*680/);
});

test('#101 ProjectRoadmap promotes action block above steps and places 1-click AI CTA + quick chips above optional input', async () => {
  const harness = loadProjectRoadmap();
  const tree = harness.render();
  const allText = textContent(tree).join('');

  const actionHeadingIdx = allText.indexOf('Prochaine action pour Préparer');
  const ctaIdx = allText.indexOf('Proposer la prochaine action');
  const chipIdx = allText.indexOf('Action courte (5–10 min)');
  const addStepIdx = allText.indexOf('Ajouter une étape');
  const stepsIdx = allText.indexOf('[→] Préparer — En cours');
  assert.ok(actionHeadingIdx >= 0 && addStepIdx > actionHeadingIdx && stepsIdx > addStepIdx, 'Action block must appear before steps list');
  assert.ok(ctaIdx > actionHeadingIdx && chipIdx > ctaIdx, '1-click CTA and quick chips must appear in priority card');

  const flattenedNodes = collectNodes(tree, (n) => Boolean(n.props?.accessibilityLabel || n.props?.accessibilityRole === 'button'));
  const ctaNodeIdx = flattenedNodes.findIndex((n) => n.props?.accessibilityRole === 'button' && textContent(n).join('') === 'Proposer la prochaine action');
  const inputNodeIdx = flattenedNodes.findIndex((n) => n.props?.accessibilityLabel === 'Précision facultative pour la prochaine action');
  assert.ok(ctaNodeIdx >= 0 && inputNodeIdx > ctaNodeIdx, 'Primary CTA must precede optional text input');

  await findButton(tree, 'Action courte (5–10 min)').props.onPress();
  assert.equal(harness.calls.nextAction.length, 1);
  assert.equal(harness.calls.nextAction[0][3], 'Action courte (5–10 min)');
});

test('#101 hides next-action quick chips under replacementPending and supports 1-click initial roadmap quick chips', async () => {
  const replacementHarness = loadProjectRoadmap({ 36: true });
  const replacementTree = replacementHarness.render();
  findButton(replacementTree, 'Réessayer le remplacement');
  assert.equal(
    collectNodes(replacementTree, (n) => textContent(n).join('') === 'Action courte (5–10 min)').length,
    0,
    'Quick chips must be hidden when replacementPending is true',
  );

  const roadmapHarness = loadProjectRoadmap({ 0: [], 9: true, 13: null, 18: true });
  const roadmapTree = roadmapHarness.render();
  await findButton(roadmapTree, 'Parcours simple en 4 étapes').props.onPress();
  assert.equal(roadmapHarness.calls.roadmap.length, 1);
  assert.equal(roadmapHarness.calls.roadmap[0][1], '123e4567-e89b-12d3-a456-426614174000');
  assert.match(roadmapHarness.calls.roadmap[0][2], /Refaire la terrasse/);
  assert.match(roadmapHarness.calls.roadmap[0][2], /Parcours simple en 4 étapes/);
});
