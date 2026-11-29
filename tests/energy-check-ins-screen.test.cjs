const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(
  path.resolve('components/EnergyCheckInsScreen.tsx'),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function createScreen() {
  const state = [[], false, false, '', false, null, null, []];
  let cursor = 0;
  const nativeComponents = Object.fromEntries(
    [
      'ActivityIndicator',
      'Pressable',
      'ScrollView',
      'Text',
      'View',
    ].map((name) => [name, name]),
  );
  nativeComponents.StyleSheet = { create: (styles) => styles };
  const react = {
    useEffect: () => {},
    useState(initialValue) {
      const index = cursor++;
      if (state[index] === undefined) state[index] = initialValue;
      return [
        state[index],
        (value) => {
          state[index] =
            typeof value === 'function' ? value(state[index]) : value;
        },
      ];
    },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => {
      if (specifier === 'react') return react;
      if (specifier === 'react-native') return nativeComponents;
      if (specifier === 'react/jsx-runtime') {
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      }
      if (specifier === '../lib/energy-check-ins') {
        return {
          loadEnergyCheckIns: async () => [],
          MENTAL_STATES: ['Serein', 'Motivé', 'Stressé', 'Dispersé', 'Découragé'],
          saveEnergyCheckIn: async () => {
            throw new Error('save should not be called in this test');
          },
        };
      }
      return require(specifier);
    },
    loaded,
    loaded.exports,
  );

  return {
    state,
    render(onBack) {
      cursor = 0;
      return loaded.exports.default({ client: {}, onBack });
    },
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

test('check-in form can be cancelled and the rest of the app remains reachable', () => {
  const renderer = createScreen();
  let returned = 0;
  let screen = renderer.render(() => returned++);

  assert.ok(findButton(screen, 'Nouveau check-in'));
  findButton(screen, 'Nouveau check-in').props.onPress();
  screen = renderer.render(() => returned++);

  assert.ok(textContent(screen).includes('1 = Épuisé'));
  assert.ok(textContent(screen).includes('5 = Excellent'));
  findButton(screen, 'Annuler').props.onPress();
  screen = renderer.render(() => returned++);
  assert.ok(findButton(screen, 'Nouveau check-in'));
  assert.equal(renderer.state[6], null);

  findButton(screen, 'Retour').props.onPress();
  assert.equal(returned, 1);
});

test('check-in form exposes independently selectable mental states', () => {
  const renderer = createScreen();
  findButton(renderer.render(() => {}), 'Nouveau check-in').props.onPress();
  const screen = renderer.render(() => {});
  const mentalStateOptions = children(screen).filter(
    (node) =>
      node.type === 'Pressable' && node.props.accessibilityRole === 'checkbox',
  );

  assert.deepEqual(
    mentalStateOptions.map((option) => textContent(option.props.children)),
    ['Serein', 'Motivé', 'Stressé', 'Dispersé', 'Découragé'],
  );
});
