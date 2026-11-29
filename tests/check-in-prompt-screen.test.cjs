const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(
  path.resolve('components/CheckInPrompt.tsx'),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function renderPrompt(onDismiss, onCheckIn) {
  const nativeComponents = Object.fromEntries(
    ['Pressable', 'Text', 'View'].map((name) => [name, name]),
  );
  nativeComponents.StyleSheet = { create: (styles) => styles };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => {
      if (specifier === 'react-native') return nativeComponents;
      if (specifier === 'react/jsx-runtime') {
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      }
      return require(specifier);
    },
    loaded,
    loaded.exports,
  );
  return loaded.exports.default({ onDismiss, onCheckIn });
}

function descendants(node) {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (!node || typeof node !== 'object') return [];
  return [node, ...descendants(node.props?.children)];
}

function textContent(node) {
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (!node || typeof node !== 'object') return String(node ?? '');
  return textContent(node.props?.children);
}

test('the in-app prompt can be cancelled or opened without a blocking modal', () => {
  let dismissed = 0;
  let opened = 0;
  const prompt = renderPrompt(
    () => dismissed++,
    () => opened++,
  );
  const buttons = descendants(prompt).filter(
    (node) => node.type === 'Pressable',
  );
  const dismiss = buttons.find(
    (button) => textContent(button.props.children) === 'Plus tard',
  );
  const checkIn = buttons.find(
    (button) =>
      textContent(button.props.children) === 'Faire le check-in',
  );

  assert.ok(dismiss);
  assert.ok(checkIn);
  dismiss.props.onPress();
  checkIn.props.onPress();
  assert.equal(dismissed, 1);
  assert.equal(opened, 1);
  assert.equal(prompt.type, 'View');
});
