const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const element = (type, props, key) => ({ type, props: { ...props, key } });
const native = Object.fromEntries(
  ['ActivityIndicator', 'Pressable', 'ScrollView', 'StyleSheet', 'Text', 'TextInput', 'View'].map(
    (n) => [n, n === 'StyleSheet' ? { create: (s) => s } : n],
  ),
);

function compileComponent(relPath, depsFactory) {
  const src = readFileSync(path.resolve(relPath), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  return (initialStates, extraDeps = {}) => {
    const states = [...initialStates];
    let idx = 0;
    const react = {
      useCallback: (fn) => fn,
      useEffect: () => {},
      useState: (init) => {
        const i = idx++;
        if (states[i] === undefined) {
          states[i] = typeof init === 'function' ? init() : init;
        }
        return [
          states[i],
          (val) => {
            states[i] = typeof val === 'function' ? val(states[i]) : val;
          },
        ];
      },
    };
    const deps = {
      react,
      'react-native': native,
      'react/jsx-runtime': { jsx: element, jsxs: element },
      ...depsFactory(extraDeps),
    };
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', outputText)(
      (s) => deps[s] ?? require(s),
      mod,
      mod.exports,
    );
    return {
      render: (props) => {
        idx = 0;
        return mod.exports.default(props);
      },
      states,
    };
  };
}

function getText(node) {
  if (Array.isArray(node)) return node.flatMap(getText);
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  return getText(node.props?.children);
}

function findButtons(node) {
  if (Array.isArray(node)) return node.flatMap(findButtons);
  if (!node || typeof node !== 'object') return [];
  const own = node.type === 'Pressable' ? [node] : [];
  return [...own, ...findButtons(node.props?.children)];
}

test('#24 ProjectHistoryPanel renders 3 distinct read-only sections with zero edit/delete buttons', () => {
  const make = compileComponent('components/ProjectHistoryPanel.tsx', () => ({
    '../lib/project-roadmap-extensions': { loadProjectHistory: async () => ({}) },
  }));
  const { render } = make([
    {
      completedActions: [{ id: 'a1', title: 'Action 80%', completed_at: '2026-12-01T10:00:00Z' }],
      refusedActions: [{ id: 'a2', title: 'Action refusée', rejection_reason: 'Trop long' }],
      sidelinedIdeas: [{ id: 'i1', content: 'Idée future' }],
    },
    false,
    '',
  ]);
  const tree = render({ client: {}, projectId: 'p1' });
  const text = getText(tree).join(' ').replace(/\s+/g, ' ');
  assert.ok(text.includes('Actions terminées'));
  assert.ok(text.includes('Action 80%'));
  assert.ok(text.includes('Propositions refusées'));
  assert.ok(text.includes('Motif : Trop long'));
  assert.ok(text.includes('Idées mises de côté'));
  assert.ok(text.includes('Idée future'));
  assert.equal(findButtons(tree).length, 0);
});

test('#27 ProjectClosurePanel confirms closure only on explicit user action', async () => {
  const closedCalls = [];
  const make = compileComponent('components/ProjectClosurePanel.tsx', () => ({
    '../lib/project-roadmap-extensions': {
      confirmProjectClosure: async (_c, id) => { closedCalls.push(id); },
      requestProjectClosureReview: async () => ({
        assistant_message: 'Bilan prêt.',
        ready_to_close: true,
        suggested_adjustment_step: null,
      }),
    },
    '../lib/project-steps': { saveProjectStep: async () => ({}) },
  }));
  const { render } = make(['', null, false, '']);
  const tree = render({
    client: {},
    project: { id: 'p1', title: 'P1', status: 'Actif' },
    steps: [],
    onClosed: async () => {},
    onAdjusted: async () => {},
    onKeepActive: () => {},
  });
  assert.equal(closedCalls.length, 0);
  const confirmBtn = findButtons(tree).find((b) =>
    getText(b).join('').includes('Confirmer la clôture du projet'),
  );
  await confirmBtn.props.onPress();
  assert.deepEqual(closedCalls, ['p1']);
});
