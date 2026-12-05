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

function renderApp(initialState = [], promptShouldShow = false) {
  const state = [...initialState];
  let stateIndex = 0;
  let effects = [];
  const appStateListeners = [];
  const promptOpportunities = [];
  const nativeComponents = {
    AppState: {
      addEventListener: (event, listener) => {
        assert.equal(event, 'change');
        appStateListeners.push(listener);
        return { remove() {} };
      },
    },
    ActivityIndicator: 'ActivityIndicator',
    Pressable: 'Pressable',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  };
  const react = {
    useEffect: (effect) => {
      effects.push(effect);
    },
    useRef: (initialValue) => ({ current: initialValue }),
    useState: (initialValue) => {
      const index = stateIndex++;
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
    if (specifier === './components/CheckInPrompt') {
      return { default: 'CheckInPrompt' };
    }
    if (specifier === './components/AppNavigation') {
      return { default: 'AppNavigation' };
    }
    if (specifier === './components/HomeScreen') {
      return { default: 'HomeScreen' };
    }
    if (specifier === './components/DashboardScreen') {
      return { default: 'DashboardScreen' };
    }
    if (specifier === './components/SettingsScreen') {
      return { default: 'SettingsScreen' };
    }
    if (specifier === './components/MemoryControlScreen') {
      return { default: 'MemoryControlScreen' };
    }
    if (specifier === './lib/check-in-prompts') {
      return {
        dismissCheckInPrompt: async () => {},
        shouldPromptForCheckIn: async (_userId, opportunity) => {
          promptOpportunities.push(opportunity);
          return promptShouldShow;
        },
      };
    }
    return require(specifier);
  };

  new Function('require', 'module', 'exports', outputText)(
    appRequire,
    appModule,
    appModule.exports,
  );
  const render = () => {
    stateIndex = 0;
    effects = [];
    const screen = appModule.exports.default();
    return { screen, effects };
  };
  return {
    get screen() {
      return render().screen;
    },
    render,
    state,
    appStateListeners,
    promptOpportunities,
  };
}

function getRenderedText(node) {
  if (Array.isArray(node)) return node.flatMap(getRenderedText);
  if (typeof node !== 'object' || node === null) return [];
  if (node.type === 'Text') return [String(node.props.children)];
  return getRenderedText(node.props.children);
}

function getRenderedNodes(node) {
  if (Array.isArray(node)) return node.flatMap(getRenderedNodes);
  if (typeof node !== 'object' || node === null) return [];
  return [node, ...getRenderedNodes(node.props.children)];
}

test('the initial screen displays a session restoration loading state', () => {
  const screen = renderApp().screen;

  assert.equal(screen.type, 'View');
  assert.deepEqual(getRenderedText(screen), ['Chargement de votre session…']);
});

test('a signed-in user can open the life domain management screen', () => {
  const screen = renderApp([
    { user: { email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]).screen;

  assert.ok(getRenderedText(screen).includes('Gérer mes domaines'));
});

test('a signed-in user can access energy check-ins without opening another flow', () => {
  const screen = renderApp([
    { user: { email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]).screen;

  assert.ok(getRenderedText(screen).includes('Check-in énergie'));
});

test('an authenticated launch offers the prompt and can be dismissed without blocking the app', async () => {
  const renderer = renderApp(
    [
      { user: { id: 'user-a', email: 'user@example.test' } },
      { id: 'user-a' },
      false,
    ],
    true,
  );
  const { effects } = renderer.render();

  effects[1]();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(renderer.state[12], true);
  let screen = renderer.screen;
  let prompt = getRenderedNodes(screen).find(
    (node) => node.type?.default === 'CheckInPrompt',
  );

  assert.ok(prompt);
  prompt.props.onDismiss();
  screen = renderer.screen;
  assert.ok(getRenderedText(screen).includes('Check-in énergie'));
  assert.equal(
    getRenderedNodes(screen).some(
      (node) => node.type?.default === 'CheckInPrompt',
    ),
    false,
  );
});

test('the prompt action opens the existing manual check-in flow', async () => {
  const renderer = renderApp(
    [
      { user: { id: 'user-a', email: 'user@example.test' } },
      { id: 'user-a' },
      false,
    ],
    true,
  );
  const { effects } = renderer.render();

  effects[1]();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(renderer.state[12], true);
  const prompt = getRenderedNodes(renderer.screen).find(
    (node) => node.type?.default === 'CheckInPrompt',
  );
  assert.ok(prompt);
  prompt.props.onCheckIn();
  assert.ok(
    getRenderedNodes(renderer.screen).some(
      (node) => node.type?.default === 'EnergyCheckInsScreen',
    ),
  );
});

test('only app launch and foreground events evaluate the prompt, not ordinary navigation', async () => {
  const renderer = renderApp([
    { user: { id: 'user-a', email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]);
  const { effects } = renderer.render();

  effects[1]();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(renderer.promptOpportunities, ['launch']);

  renderer.appStateListeners[0]('background');
  renderer.appStateListeners[0]('active');
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(renderer.promptOpportunities, ['launch', 'foreground']);

  const projectsButton = getRenderedNodes(renderer.screen).find(
    (node) =>
      node.type === 'Pressable' &&
      getRenderedText(node).join('') === 'Mes projets',
  );
  projectsButton.props.onPress();
  const screenAfterNavigation = renderer.screen;
  assert.ok(
    getRenderedNodes(screenAfterNavigation).some(
      (node) => node.type?.default === 'ProjectsScreen',
    ),
  );
  assert.deepEqual(renderer.promptOpportunities, ['launch', 'foreground']);
});

test('signed-in app renders permanent AppNavigation and HomeScreen and switches to dashboard/settings', () => {
  const renderer = renderApp([
    { user: { id: 'user-a', email: 'user@example.test' } },
    { id: 'user-a' },
    false,
  ]);
  let screen = renderer.screen;
  const nav = getRenderedNodes(screen).find(
    (node) => node.type?.default === 'AppNavigation',
  );
  assert.ok(nav);
  assert.ok(
    getRenderedNodes(screen).some(
      (node) => node.type?.default === 'HomeScreen',
    ),
  );

  nav.props.onSelectTab('dashboard');
  screen = renderer.screen;
  assert.ok(
    getRenderedNodes(screen).some(
      (node) => node.type?.default === 'DashboardScreen',
    ),
  );

  nav.props.onSelectTab('settings');
  screen = renderer.screen;
  assert.ok(
    getRenderedNodes(screen).some(
      (node) => node.type?.default === 'SettingsScreen',
    ),
  );
});
