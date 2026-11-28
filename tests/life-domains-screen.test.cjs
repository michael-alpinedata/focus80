const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const {
  deactivateLifeDomain,
  loadLifeDomains,
  saveLifeDomain,
} = require('./life-domains-test-module.cjs');

const source = readFileSync(
  path.resolve('components/LifeDomainsScreen.tsx'),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

const domainRows = [
  { id: 'work', name: 'Professionnel', is_active: true },
  { id: 'family', name: 'Personnel & Famille', is_active: true },
  { id: 'home', name: 'Maison & Quotidien', is_active: false },
  { id: 'health', name: 'Santé & Bien-être', is_active: true },
];

function createScreen(initialState = []) {
  let state = initialState.slice();
  let cursor = 0;
  const nativeComponents = {
    ActivityIndicator: 'ActivityIndicator',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  };
  const react = {
    useEffect: () => {},
    useState: (initialValue) => {
      const index = cursor++;
      if (state[index] === undefined) state[index] = initialValue;
      return [state[index], (value) => {
        state[index] = typeof value === 'function' ? value(state[index]) : value;
      }];
    },
  };
  const jsxRuntime = {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  };
  const componentModule = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => {
      if (specifier === 'react') return react;
      if (specifier === 'react-native') return nativeComponents;
      if (specifier === 'react/jsx-runtime') return jsxRuntime;
      if (specifier === '../lib/life-domains') {
        return {
          deactivateLifeDomain,
          loadLifeDomains,
          saveLifeDomain,
        };
      }
      return require(specifier);
    },
    componentModule,
    componentModule.exports,
  );

  return {
    render() {
      cursor = 0;
      return componentModule.exports.default({
        client: { from() { throw new Error('unexpected database request'); } },
        onBack() {},
      });
    },
    getState: () => state,
  };
}

function children(node) {
  if (Array.isArray(node)) return node.flatMap(children);
  if (!node || typeof node !== 'object') return [];
  return [node, ...children(node.props?.children)];
}

function textContent(node) {
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (!node || typeof node !== 'object') return String(node ?? '');
  return textContent(node.props?.children);
}

function findButton(screen, label) {
  return children(screen).find(
    (node) =>
      node.type === 'Pressable' && textContent(node.props.children) === label,
  );
}

test('management lists every domain once with its active state and actions', () => {
  const renderer = createScreen([domainRows, false, false, '', undefined, '', null]);
  const screen = renderer.render();
  const renderedText = children(screen)
    .filter((node) => node.type === 'Text')
    .map((node) => textContent(node.props.children));

  for (const domain of domainRows) {
    assert.equal(renderedText.filter((text) => text === domain.name).length, 1);
    assert.ok(renderedText.includes(domain.is_active ? 'Actif' : 'Désactivé'));
  }
  assert.ok(findButton(screen, 'Modifier'));
  assert.ok(findButton(screen, 'Désactiver'));
});

test('cancelling deactivation closes the confirmation without changing the domain', () => {
  const renderer = createScreen([domainRows, false, false, '', undefined, '', null]);
  let screen = renderer.render();
  findButton(screen, 'Désactiver').props.onPress();
  screen = renderer.render();

  assert.ok(textContent(screen).includes('Désactiver « Professionnel » ?'));
  findButton(screen, 'Annuler').props.onPress();
  screen = renderer.render();

  assert.equal(renderer.getState()[6], null);
  assert.equal(textContent(screen).includes('Désactiver « Professionnel » ?'), false);
  assert.equal(domainRows[0].is_active, true);
});

test('creating a domain opens a name-only form and visibly rejects blank names', async () => {
  const renderer = createScreen([domainRows, false, false, '', undefined, '', null]);
  let screen = renderer.render();
  findButton(screen, 'Créer un domaine').props.onPress();
  screen = renderer.render();

  const inputs = children(screen).filter((node) => node.type === 'TextInput');
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].props.accessibilityLabel, 'Nom du domaine');
  inputs[0].props.onChangeText('   ');
  screen = renderer.render();
  await findButton(screen, 'Enregistrer').props.onPress();
  screen = renderer.render();

  assert.ok(textContent(screen).includes('Le nom est requis.'));
  assert.deepEqual(renderer.getState()[0], domainRows);
});
