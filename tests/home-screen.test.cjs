const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('components/HomeScreen.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

const element = (type, props, key) => ({ type, props: { ...props, key } });

function createHarness(overrides = {}) {
  const states = [
    overrides.mode ?? 'daily',
    true,
    false,
    '',
    overrides.projects ?? [],
    overrides.todayCheckIn ?? null,
    overrides.recommendation ?? null,
    overrides.adaptation ?? null,
    overrides.restDay ?? null,
    overrides.balance ?? null,
    overrides.activeAction ?? null,
    overrides.activeActionProject ?? null,
    false,
    '',
    false,
    false,
    overrides.onboarding ?? { initial_completed: false, initial_deferred: false, dismissed_tips: [] },
    '',
    [],
    '',
    false,
    false,
  ];
  let hookIndex = 0;
  const calls = { dismiss: [], alternative: [], rest: [], openProjects: [] };

  const react = {
    useCallback: (fn) => fn,
    useEffect: () => {},
    useState: (initial) => {
      const idx = hookIndex++;
      if (states[idx] === undefined) {
        states[idx] = typeof initial === 'function' ? initial() : initial;
      }
      return [
        states[idx],
        (val) => {
          states[idx] = typeof val === 'function' ? val(states[idx]) : val;
        },
      ];
    },
  };

  const native = Object.fromEntries(
    ['ActivityIndicator', 'Pressable', 'ScrollView', 'StyleSheet', 'Text', 'TextInput', 'View'].map(
      (n) => [n, n === 'StyleSheet' ? { create: (s) => s } : n],
    ),
  );

  const deps = {
    react,
    'react-native': native,
    'react/jsx-runtime': { jsx: element, jsxs: element },
    '../lib/energy-check-ins': { loadEnergyCheckIns: async () => [] },
    '../lib/onboarding': {
      dismissProgressiveTip: async () => ({ initial_completed: true, initial_deferred: false, dismissed_tips: [] }),
      deferInitialOnboarding: async () => ({ initial_completed: false, initial_deferred: true, dismissed_tips: [] }),
      isTipVisible: (o, id) => !o.dismissed_tips.includes(id),
      loadOnboardingState: async () => states[16],
      markInitialOnboardingCompleted: async () => ({ initial_completed: true, initial_deferred: false, dismissed_tips: [] }),
      shouldShowInitialOnboarding: (o, count) => count === 0 && !o.initial_completed && !o.initial_deferred,
    },
    '../lib/project-actions': {
      completeProjectActionAt80: async () => ({}),
      loadActiveProjectAction: async () => null,
    },
    '../lib/project-intake': {
      requestProjectIntake: async () => ({ assistant_message: 'Question suivante ?', proposal: null }),
    },
    '../lib/project-recommendation': {
      acceptRestDay: async () => {
        calls.rest.push(true);
        return { id: 'r1', rest_date: '2026-12-05', accepted_at: '2026-12-05T10:00:00Z' };
      },
      evaluatePortfolioBalance: () => null,
      getTodayCheckIn: () => null,
      loadRecommendationFeedback: async () => [],
      loadTodayRestDay: async () => null,
      recordRecommendationFeedback: async (_c, input) => {
        if (input.feedbackType === 'dismissed') calls.dismiss.push(input);
        else calls.alternative.push(input);
        return {};
      },
      requestEnergyAdaptation: async () => ({ assistant_message: '', adaptation: null }),
      requestProjectRecommendation: async () => ({ assistant_message: '', recommendation: null }),
    },
    '../lib/projects': { loadProjects: async () => [] },
    './OnboardingGuide': {
      OnboardingGuide: 'OnboardingGuide',
      ProgressiveTipBanner: 'ProgressiveTipBanner',
    },
    './VoiceAssistantBar': { default: 'VoiceAssistantBar' },
    './WorkSessionScreen': { default: 'WorkSessionScreen' },
  };

  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (spec) => deps[spec] ?? require(spec),
    mod,
    mod.exports,
  );

  const render = () => {
    hookIndex = 0;
    return mod.exports.default({
      client: {},
      userId: 'user-a',
      onOpenCheckIn: () => {},
      onOpenProjects: (id) => calls.openProjects.push(id),
      onOpenDomains: () => {},
      onStartGuidedProject: () => {},
      onStartManualProject: () => {},
    });
  };

  return { render, calls, selectDefaultHomeMode: mod.exports.selectDefaultHomeMode };
}

function getText(node) {
  if (Array.isArray(node)) return node.flatMap(getText);
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  return getText(node.props?.children);
}

function findNodes(node) {
  if (Array.isArray(node)) return node.flatMap(findNodes);
  if (typeof node !== 'object' || node === null) return [];
  return [node, ...findNodes(node.props?.children)];
}

test('#23 selectDefaultHomeMode selects adaptive defaults and HomeScreen switches modes freely', () => {
  const harness = createHarness({
    projects: [{ id: 'p1', title: 'App', status: 'Actif' }],
    recommendation: {
      assistant_message: 'Basé sur : importance Prioritaire.',
      recommendation: {
        project_id: 'p1',
        project_title: 'App',
        domain_name: 'Pro',
        justification: 'Basé sur : importance Prioritaire.',
        used_factors: ['importance Prioritaire'],
      },
    },
    adaptation: {
      assistant_message: 'Repos conseillé.',
      adaptation: {
        level: 'repos complet',
        workload_summary: 'Repos complet',
        action_nature: 'repos',
        recommended_duration_minutes: null,
        justification: 'Énergie 1/5',
      },
    },
  });

  assert.equal(
    harness.selectDefaultHomeMode({
      activeProjects: [],
      activeAction: null,
      todayCheckIn: null,
      adaptation: null,
      restDay: null,
    }),
    'assistant',
  );
  assert.equal(
    harness.selectDefaultHomeMode({
      activeProjects: [{ id: 'p1' }],
      activeAction: { id: 'a1' },
      todayCheckIn: { energy: 4, mental_states: ['Motivé'] },
      adaptation: null,
      restDay: null,
    }),
    'action',
  );

  let tree = harness.render();
  const allText = getText(tree).join(' ');
  assert.ok(allText.includes('Projet recommandé'));
  assert.ok(allText.includes('Basé sur : importance Prioritaire.'));
  assert.ok(allText.includes('Accepter la journée de repos'));

  const actionBtn = findNodes(tree).find(
    (n) => n.type === 'Pressable' && getText(n).join('') === 'Mode Action',
  );
  actionBtn.props.onPress();
  tree = harness.render();
  assert.ok(getText(tree).join(' ').includes('Prochaine action'));

  const assistantBtn = findNodes(tree).find(
    (n) => n.type === 'Pressable' && getText(n).join('') === 'Assistant IA',
  );
  assistantBtn.props.onPress();
  tree = harness.render();
  assert.ok(getText(tree).join(' ').includes('Assistant IA Focus80'));
});

test('#30 HomeScreen shows OnboardingGuide when user has 0 projects', () => {
  const harness = createHarness({ projects: [] });
  const tree = harness.render();
  assert.ok(findNodes(tree).some((n) => n.type === 'OnboardingGuide'));
});
