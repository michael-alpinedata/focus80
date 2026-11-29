const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const appPath = path.resolve('App.tsx');
const appSource = readFileSync(appPath, 'utf8');
const { outputText } = ts.transpileModule(appSource, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function renderApp(initialState = []) {
  let stateIndex = 0;
  const nativeComponents = {
    ActivityIndicator: 'ActivityIndicator',
    Pressable: 'Pressable',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  };
  const react = {
    useEffect: () => {},
    useRef: (initialValue) => ({ current: initialValue }),
    useState: (initialValue) => {
      const index = stateIndex++;
      return [initialState[index] ?? initialValue, () => {}];
    },
  };
  const appModule = { exports: {} };
  const appRequire = (specifier) => {
    if (specifier === 'react') return react;
    if (specifier === 'react-native') return nativeComponents;
    if (specifier === 'expo-status-bar') return { StatusBar: 'StatusBar' };
    if (specifier === './lib/supabase') {
      return {
        supabase: {
          auth: {
            onAuthStateChange: () => ({
              data: { subscription: { unsubscribe() {} } },
            }),
          },
        },
      };
    }
    if (specifier === './lib/auth') {
      return {
        getUserFacingAuthError: () => 'Erreur',
        restoreAuthSession: async () => ({ session: null, profile: null }),
        signIn: async () => {},
        signOut: async () => {},
        signUp: async () => {},
      };
    }
    if (specifier === './components/LifeDomainsScreen') {
      return { default: 'LifeDomainsScreen' };
    }
    if (specifier === './components/ProjectsScreen') {
      return { default: 'ProjectsScreen' };
    }
    if (specifier === './components/EnergyCheckInsScreen') {
      return { default: 'EnergyCheckInsScreen' };
    }
    return require(specifier);
  };

  new Function('require', 'module', 'exports', outputText)(
    appRequire,
    appModule,
    appModule.exports,
  );
  return appModule.exports.default();
}

function getRenderedText(node) {
  if (Array.isArray(node)) return node.flatMap(getRenderedText);
  if (typeof node !== 'object' || node === null) return [];
  if (node.type === 'Text') return [String(node.props.children)];
  return getRenderedText(node.props.children);
}

test('the initial screen displays a session restoration loading state', () => {
  const screen = renderApp();

  assert.equal(screen.type, 'View');
  assert.deepEqual(getRenderedText(screen), ['Chargement de votre session…']);
});

test('a signed-in user can open the life domain management screen', () => {
  const screen = renderApp([
    { user: { email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]);

  assert.ok(getRenderedText(screen).includes('Gérer mes domaines'));
});

test('a signed-in user can access energy check-ins without opening another flow', () => {
  const screen = renderApp([
    { user: { email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]);

  assert.ok(getRenderedText(screen).includes('Check-in énergie'));
});
