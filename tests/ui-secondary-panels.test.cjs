const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SCREEN_FILES = [
  'components/DashboardScreen.tsx',
  'components/SettingsScreen.tsx',
  'components/MemoryControlScreen.tsx',
  'components/EnergyCheckInsScreen.tsx',
  'components/LifeDomainsScreen.tsx',
];

const PANEL_FILES = [
  'components/IdeaReviewPanel.tsx',
  'components/ProjectHistoryPanel.tsx',
  'components/ProjectCyclesPanel.tsx',
  'components/ProjectClosurePanel.tsx',
  'components/ProjectReprisePanel.tsx',
  'components/ProjectDeadlinesAndRevisionPanel.tsx',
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

test('#102 secondary screens and 6 project panels style every Pressable and adopt Calm Focus80 tokens', () => {
  for (const rel of SCREEN_FILES) {
    const { src, found } = collectPressableElements(rel);
    assert.ok(found.length > 0, `${rel} should render Pressables`);
    for (const item of found) {
      assert.equal(item.hasStyle, true, `${rel}:${item.line} has an unstyled <Pressable>`);
    }
    assert.doesNotMatch(src, /from ['"]\.\.\/lib\/theme['"]|\bPlatform\b/);
    assert.match(src, /#F4F6F1/);
    assert.match(src, /#1B4D3E/);
    assert.match(src, /#DCE5DC/);
    assert.match(src, /maxWidth:\s*680/);
  }

  for (const rel of PANEL_FILES) {
    const { src, found } = collectPressableElements(rel);
    for (const item of found) {
      assert.equal(item.hasStyle, true, `${rel}:${item.line} has an unstyled <Pressable>`);
    }
    assert.doesNotMatch(src, /from ['"]\.\.\/lib\/theme['"]|\bPlatform\b/);
    assert.match(src, /#1B4D3E/);
    assert.match(src, /#DCE5DC/);
  }
});

test('#102 DashboardScreen renders styled Back pill and visual progress bar per project', () => {
  const source = fs.readFileSync(path.resolve('components/DashboardScreen.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const element = (type, props, key) => ({ type, props: { ...props, key } });
  const states = [
    {
      completedActionsCount: 4,
      activeDaysLast14: 6,
      checkInsCount: 5,
      hasHistory: true,
      projects: [
        {
          projectId: 'p1',
          title: 'Rédiger mon livre',
          domainName: 'Création',
          status: 'Actif',
          progressPercent: 65,
        },
      ],
    },
    null,
    false,
    false,
    '',
    '',
  ];
  let hookIndex = 0;
  const loaded = { exports: {} };
  const dependencies = {
    react: {
      useCallback: (cb) => cb,
      useEffect: () => {},
      useState: () => [states[hookIndex++], () => {}],
    },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': Object.fromEntries(
      ['ActivityIndicator', 'Pressable', 'ScrollView', 'StyleSheet', 'Text', 'View'].map(
        (name) => [name, name === 'StyleSheet' ? { create: (s) => s } : name],
      ),
    ),
    '../lib/dashboard': {
      loadDashboardMetrics: async () => states[0],
      requestPeriodicInsights: async () => ({ assistant_message: '', trends: [], facilitators: [], blockers: [] }),
    },
  };
  new Function('require', 'module', 'exports', outputText)(
    (name) => dependencies[name],
    loaded,
    loaded.exports,
  );
  const tree = loaded.exports.default({ client: {}, onBack: () => {} });

  const nodes = [];
  const visit = (node) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    nodes.push(node);
    visit(node.props?.children);
  };
  visit(tree);

  const backBtn = nodes.find(
    (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'button' && n.props?.children?.props?.children === 'Retour',
  );
  assert.ok(backBtn?.props?.style, 'Dashboard Retour button must have explicit style');

  const progressFill = nodes.find(
    (n) => Array.isArray(n.props?.style) && n.props.style.some((part) => part && part.width === '65%'),
  );
  assert.ok(progressFill, 'Dashboard project row must render a proportional visual progress bar');
});
