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
const hooks = [
  [{ id: 's1', project_id: 'p1', name: 'Préparer', description: '', milestone_date: null, status: 'En cours', position: 0, weight: 13 }],
  62.5,
  undefined,
  '',
  '',
  '',
  'À venir',
  '',
  false,
];
let hookIndex = 0;
const element = (type, props, key) => ({ type, props: { ...props, key } });
const dependencies = {
  react: {
    useCallback: callback => callback,
    useEffect: () => {},
    useState: () => [hooks[hookIndex++], () => {}],
  },
  'react/jsx-runtime': { jsx: element, jsxs: element },
  'react-native': Object.fromEntries(['ActivityIndicator', 'Pressable', 'ScrollView', 'StyleSheet', 'Text', 'TextInput', 'View']
    .map(name => [name, name === 'StyleSheet' ? { create: styles => styles } : name])),
  '../lib/project-steps': {
    completeProjectStep: async () => {},
    loadProjectProgress: async () => 62.5,
    loadProjectSteps: async () => hooks[0],
    reorderProjectSteps: async () => {},
    saveProjectStep: async () => {},
  },
};
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  name => dependencies[name],
  loaded,
  loaded.exports,
);

function visibleText(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(visibleText);
  const children = visibleText(node.props?.children);
  return node.type === 'Text' ? [children.join('')] : children;
}

test('roadmap displays only the rounded overall percentage and existing step status', () => {
  hookIndex = 0;
  const tree = loaded.exports.default({ client: {}, projectId: 'p1' });
  const text = visibleText(tree);

  assert.ok(text.includes('Progression : 63 %'), JSON.stringify(text));
  assert.ok(text.some(value => value.includes('Préparer — En cours')));
  assert.equal(text.some(value => value.includes('13')), false);
  assert.equal(text.some(value => /poids|pondér|breakdown/i.test(value)), false);
  assert.equal(text.some(value => /progress.?bar|progress.?chart/i.test(value)), false);
});
