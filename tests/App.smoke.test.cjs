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

function renderApp() {
  const nativeComponents = {
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    View: 'View',
  };
  const appModule = { exports: {} };
  const appRequire = (specifier) => {
    if (specifier === 'react-native') return nativeComponents;
    if (specifier === 'expo-status-bar') return { StatusBar: 'StatusBar' };
    if (specifier === './lib/supabase') return { supabase: {} };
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

test('the initial screen renders only neutral startup content', () => {
  const screen = renderApp();

  assert.equal(screen.type, 'View');
  assert.deepEqual(getRenderedText(screen), [
    'Focus80',
    'Votre application est prête.',
  ]);
});
