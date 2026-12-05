const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function transpile(filePath) {
  const source = readFileSync(path.resolve(filePath), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
}

const workSessionsJs = transpile('lib/work-sessions.ts');
const projectIdeasJs = transpile('lib/project-ideas.ts');
const projectActionsJs = transpile('lib/project-actions.ts');
const workSessionScreenJs = transpile('components/WorkSessionScreen.tsx');

const projectId = '123e4567-e89b-12d3-a456-426614174000';
const stepId = '123e4567-e89b-12d3-a456-426614174001';
const actionId = '123e4567-e89b-12d3-a456-426614174002';

function createAction(overrides = {}) {
  return {
    id: actionId,
    project_id: projectId,
    step_id: stepId,
    title: 'Écrire l’introduction',
    description: 'Poser le contexte en 5 lignes.',
    completion_criteria: 'Un brouillon lisible de 5 lignes est prêt.',
    estimated_duration_minutes: 20,
    status: 'Active',
    completed_at: null,
    ...overrides,
  };
}

function createHarness({
  action = createAction(),
  savedSession = null,
  timerReviewBehavior,
  unblockBehavior,
  completeError = null,
} = {}) {
  const state = [];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  const effects = [];
  const effectCleanups = [];
  let intervals = [];
  const calls = {
    start: [],
    save: [],
    load: [],
    complete: [],
    updateAction: [],
    captureIdea: [],
    timerReview: [],
    unblock: [],
    onCompleted: [],
    onUpdated: [],
    onExit: 0,
    onSwitchProject: 0,
  };

  let currentSavedSession = savedSession;

  const workSessionsMod = { exports: {} };
  new Function('require', 'module', 'exports', workSessionsJs)(
    (spec) => require(spec),
    workSessionsMod,
    workSessionsMod.exports,
  );
  workSessionsMod.exports.clearWorkSessionStore();

  const projectIdeasMod = { exports: {} };
  new Function('require', 'module', 'exports', projectIdeasJs)(
    (spec) => {
      if (spec === './project-steps') return { saveProjectStep: async () => ({}) };
      return require(spec);
    },
    projectIdeasMod,
    projectIdeasMod.exports,
  );
  projectIdeasMod.exports.clearProjectIdeasStore();

  const react = {
    useEffect(fn) {
      effects.push(fn);
    },
    useRef(initial) {
      const idx = refIndex++;
      if (!refs[idx]) refs[idx] = { current: initial };
      return refs[idx];
    },
    useState(initial) {
      const idx = stateIndex++;
      if (state[idx] === undefined) {
        state[idx] = typeof initial === 'function' ? initial() : initial;
      }
      return [
        state[idx],
        (value) => {
          state[idx] = typeof value === 'function' ? value(state[idx]) : value;
        },
      ];
    },
  };

  const native = Object.fromEntries(
    ['Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map((name) => [
      name,
      name,
    ]),
  );
  native.StyleSheet = { create: (styles) => styles };

  const screenMod = { exports: {} };
  new Function('require', 'module', 'exports', workSessionScreenJs)(
    (spec) => {
      if (spec === 'react') return react;
      if (spec === 'react/jsx-runtime') {
        return {
          jsx: (type, props, key) => ({ type, props: { ...props, key } }),
          jsxs: (type, props, key) => ({ type, props: { ...props, key } }),
        };
      }
      if (spec === 'react-native') return native;
      if (spec === '../lib/work-sessions') {
        return {
          ...workSessionsMod.exports,
          loadSavedWorkSession: async (...args) => {
            calls.load.push(args);
            return currentSavedSession;
          },
          startWorkSession: async (...args) => {
            calls.start.push(args);
            const res = await workSessionsMod.exports.startWorkSession(...args);
            currentSavedSession = res;
            return res;
          },
          saveWorkSessionProgress: async (...args) => {
            calls.save.push(args);
            const res = await workSessionsMod.exports.saveWorkSessionProgress(
              ...args,
            );
            currentSavedSession = res.status === 'completed' ? null : res;
            return res;
          },
          requestTimerEndReview: async (...args) => {
            calls.timerReview.push(args);
            if (timerReviewBehavior) return timerReviewBehavior(...args);
            return workSessionsMod.exports.requestTimerEndReview(...args);
          },
          requestSessionUnblock: async (...args) => {
            calls.unblock.push(args);
            if (unblockBehavior) return unblockBehavior(...args);
            return workSessionsMod.exports.requestSessionUnblock(...args);
          },
        };
      }
      if (spec === '../lib/project-ideas') {
        return {
          ...projectIdeasMod.exports,
          captureQuickIdea: async (...args) => {
            calls.captureIdea.push(args);
            return projectIdeasMod.exports.captureQuickIdea(...args);
          },
        };
      }
      if (spec === '../lib/project-actions') {
        return {
          completeProjectActionAt80: async (...args) => {
            calls.complete.push(args);
            if (completeError) throw completeError;
            return { ...action, status: 'Terminée', completed_at: '2026-12-05T12:00:00Z' };
          },
          updateActiveProjectAction: async (...args) => {
            calls.updateAction.push(args);
            return { ...action, ...args[3] };
          },
        };
      }
      return require(spec);
    },
    screenMod,
    screenMod.exports,
  );

  const client = {
    from() {
      throw new Error('Unexpected table in schema cache');
    },
  };

  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    effects.length = 0;
    return screenMod.exports.default({
      client,
      projectId,
      stepId,
      projectTitle: 'Mon Projet Focus',
      action,
      onActionCompleted: async (completed) => {
        calls.onCompleted.push(completed);
      },
      onActionUpdated: async (updated) => {
        calls.onUpdated.push(updated);
      },
      onExit: async () => {
        calls.onExit += 1;
      },
      onSwitchProject: async () => {
        calls.onSwitchProject += 1;
      },
    });
  };

  const mount = async () => {
    const prevSetInterval = global.setInterval;
    const prevClearInterval = global.clearInterval;
    global.setInterval = (cb) => {
      const id = intervals.length + 1;
      intervals.push({ id, cb, active: true });
      return id;
    };
    global.clearInterval = (id) => {
      const found = intervals.find((i) => i.id === id);
      if (found) found.active = false;
    };
    try {
      render();
      for (const eff of effects) {
        const cleanup = eff();
        if (typeof cleanup === 'function') effectCleanups.push(cleanup);
      }
      await new Promise((r) => setImmediate(r));
      return render();
    } finally {
      global.setInterval = prevSetInterval;
      global.clearInterval = prevClearInterval;
    }
  };

  const runTimerEffect = () => {
    const prevSetInterval = global.setInterval;
    const prevClearInterval = global.clearInterval;
    global.setInterval = (cb) => {
      const id = intervals.length + 1;
      intervals.push({ id, cb, active: true });
      return id;
    };
    global.clearInterval = (id) => {
      const found = intervals.find((i) => i.id === id);
      if (found) found.active = false;
    };
    try {
      const timerEffect = effects[1];
      if (timerEffect) {
        const cleanup = timerEffect();
        if (typeof cleanup === 'function') effectCleanups.push(cleanup);
      }
    } finally {
      global.setInterval = prevSetInterval;
      global.clearInterval = prevClearInterval;
    }
  };

  const tickTimer = (seconds = 1) => {
    const activeIntervals = intervals.filter((i) => i.active);
    const latest = activeIntervals[activeIntervals.length - 1];
    assert.ok(latest, 'Expected active timer interval');
    for (let i = 0; i < seconds; i += 1) {
      latest.cb();
    }
  };

  const settle = async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    await new Promise((r) => setImmediate(r));
  };

  return {
    calls,
    mount,
    render,
    runTimerEffect,
    settle,
    tickTimer,
    getSavedSession: () => currentSavedSession,
    loadIdeas: () => projectIdeasMod.exports.loadProjectIdeas(client, projectId),
  };
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (tree === null || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return text(node.props?.children);
}

function findButton(tree, label) {
  const btn = nodes(tree).find(
    (n) => n.type === 'Pressable' && text(n).trim() === label,
  );
  assert.ok(btn, `Expected button "${label}" in:\n${text(tree)}`);
  return btn;
}

function findInput(tree, label) {
  const input = nodes(tree).find(
    (n) => n.type === 'TextInput' && n.props?.accessibilityLabel === label,
  );
  assert.ok(input, `Expected input "${label}"`);
  return input;
}

test('#15 displays action, DoD, default/adjustable timer, rejects invalid durations, and manages temporary substeps', async () => {
  const harnessNoEstimate = createHarness({
    action: createAction({ estimated_duration_minutes: null }),
  });
  let tree = await harnessNoEstimate.mount();
  assert.ok(text(tree).includes('Écrire l’introduction'));
  assert.ok(text(tree).includes('Un brouillon lisible de 5 lignes est prêt.'));
  assert.equal(
    findInput(tree, 'Durée du minuteur (minutes)').props.value,
    '15',
  );

  // Rejects invalid durations
  for (const invalid of ['0', '-5', '2.5']) {
    findInput(tree, 'Durée du minuteur (minutes)').props.onChangeText(invalid);
    tree = harnessNoEstimate.render();
    await findButton(tree, 'Démarrer la session').props.onPress();
    tree = harnessNoEstimate.render();
    assert.match(text(tree), /entier positif/i);
    assert.equal(harnessNoEstimate.calls.start.length, 0);
  }

  // Substeps: add, edit, toggle, delete
  findInput(tree, 'Nouvelle sous-étape').props.onChangeText('Ouvrir brouillon');
  tree = harnessNoEstimate.render();
  await findButton(tree, 'Ajouter la sous-étape').props.onPress();
  tree = harnessNoEstimate.render();
  assert.ok(text(tree).includes('☐ Ouvrir brouillon'));

  findButton(tree, 'Modifier').props.onPress();
  tree = harnessNoEstimate.render();
  findInput(tree, 'Modifier Ouvrir brouillon').props.onChangeText(
    'Ouvrir note finale',
  );
  tree = harnessNoEstimate.render();
  await findButton(tree, 'Enregistrer la sous-étape').props.onPress();
  tree = harnessNoEstimate.render();
  assert.ok(text(tree).includes('☐ Ouvrir note finale'));

  await findButton(tree, '☐ Ouvrir note finale').props.onPress();
  tree = harnessNoEstimate.render();
  assert.ok(text(tree).includes('✓ Ouvrir note finale'));

  findInput(tree, 'Nouvelle sous-étape').props.onChangeText('À supprimer');
  tree = harnessNoEstimate.render();
  await findButton(tree, 'Ajouter la sous-étape').props.onPress();
  tree = harnessNoEstimate.render();
  const deleteButtons = nodes(tree).filter(
    (n) =>
      n.type === 'Pressable' &&
      n.props?.accessibilityLabel === 'Supprimer À supprimer',
  );
  await deleteButtons[0].props.onPress();
  tree = harnessNoEstimate.render();
  assert.equal(text(tree).includes('À supprimer'), false);

  // Start with valid adjusted duration
  findInput(tree, 'Durée du minuteur (minutes)').props.onChangeText('10');
  tree = harnessNoEstimate.render();
  findButton(tree, 'Démarrer la session').props.onPress();
  await harnessNoEstimate.settle();
  tree = harnessNoEstimate.render();
  assert.equal(harnessNoEstimate.calls.start.length, 1);
  assert.equal(harnessNoEstimate.calls.start[0][1].durationMinutes, 10);
  assert.ok(text(tree).includes('Temps restant : 10:00'));
});

test('#16 supports Pause/Reprendre, Reprendre plus tard, Terminer la session, restoration, and project-switch auto-save', async () => {
  const harness = createHarness();
  let tree = await harness.mount();
  findInput(tree, 'Nouvelle sous-étape').props.onChangeText('Étape temporaire');
  tree = harness.render();
  findButton(tree, 'Ajouter la sous-étape').props.onPress();
  await harness.settle();
  tree = harness.render();
  findButton(tree, 'Démarrer la session').props.onPress();
  await harness.settle();
  tree = harness.render();
  harness.runTimerEffect();
  harness.tickTimer(5);
  tree = harness.render();
  assert.ok(text(tree).includes('Temps écoulé : 00:05'));

  // Pause & Reprendre
  findButton(tree, 'Pause').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Session en pause'));
  findButton(tree, 'Reprendre');
  findButton(tree, 'Reprendre').props.onPress();
  await harness.settle();
  tree = harness.render();
  findButton(tree, 'Pause');

  // Switch project auto-saves without completing action
  findButton(tree, 'Changer de projet').props.onPress();
  await harness.settle();
  assert.equal(harness.calls.onSwitchProject, 1);
  assert.equal(harness.calls.complete.length, 0);
  const lastSave = harness.calls.save[harness.calls.save.length - 1];
  assert.equal(lastSave[2], 'project_switch');
  assert.equal(lastSave[1].elapsed_seconds, 5);

  // Reopen restores saved substeps & elapsed time
  const restoredHarness = createHarness({
    savedSession: harness.getSavedSession(),
  });
  let restoredTree = await restoredHarness.mount();
  assert.ok(text(restoredTree).includes('Session en pause'));
  assert.ok(text(restoredTree).includes('Temps écoulé : 00:05'));
  assert.ok(text(restoredTree).includes('☐ Étape temporaire'));

  // Reprendre plus tard saves and exits without completing action
  findButton(restoredTree, 'Reprendre plus tard').props.onPress();
  await restoredHarness.settle();
  assert.equal(restoredHarness.calls.onExit, 1);
  assert.equal(restoredHarness.calls.complete.length, 0);

  // Terminer la session saves final completed session state without completing action at 80%
  const finishHarness = createHarness({
    savedSession: {
      ...harness.getSavedSession(),
      status: 'active',
    },
  });
  const finishTree = await finishHarness.mount();
  findButton(finishTree, 'Terminer la session').props.onPress();
  await finishHarness.settle();
  assert.equal(finishHarness.calls.onExit, 1);
  assert.equal(finishHarness.calls.complete.length, 0);
  assert.equal(
    finishHarness.calls.save[finishHarness.calls.save.length - 1][2],
    'finish',
  );
});

test('#17 Fait à 80 % completes action with double-click protection', async () => {
  const harness = createHarness();
  const tree = await harness.mount();
  const button = findButton(tree, 'Fait à 80 % — C’est suffisant !');
  button.props.onPress();
  button.props.onPress();
  await harness.settle();
  assert.equal(harness.calls.complete.length, 1);
  assert.equal(harness.calls.onCompleted.length, 1);
});

test('#18 quick idea capture works during session without AI call or disturbing timer/substeps', async () => {
  const harness = createHarness();
  let tree = await harness.mount();
  findInput(tree, 'Nouvelle sous-étape').props.onChangeText('Sous-étape gardée');
  tree = harness.render();
  findButton(tree, 'Ajouter la sous-étape').props.onPress();
  await harness.settle();
  tree = harness.render();
  findButton(tree, 'Démarrer la session').props.onPress();
  await harness.settle();
  tree = harness.render();

  findButton(tree, 'Capturer une idée').props.onPress();
  tree = harness.render();

  // Empty idea rejected
  findButton(tree, 'Enregistrer l’idée').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.match(text(tree), /saisir une idée/i);

  // Valid idea saved without AI
  findInput(tree, 'Idée à capturer rapidement').props.onChangeText(
    '  Vérifier les exemples  ',
  );
  tree = harness.render();
  findButton(tree, 'Enregistrer l’idée').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.equal(harness.calls.captureIdea.length, 2);
  const storedIdeas = await harness.loadIdeas();
  assert.equal(storedIdeas.length, 1);
  assert.equal(storedIdeas[0].content, 'Vérifier les exemples');
  assert.equal(harness.calls.unblock.length, 0);
  assert.equal(harness.calls.timerReview.length, 0);
  assert.ok(text(tree).includes('Idée enregistrée dans « En attente ».'));
  assert.ok(text(tree).includes('☐ Sous-étape gardée'));
  assert.ok(text(tree).includes('Temps restant : 20:00'));
});

test('#37 Besoin d aide keeps session intact, proposes substeps or action adaptation only after explicit confirmation, and handles errors', async () => {
  let attempt = 0;
  const harness = createHarness({
    unblockBehavior: async () => {
      attempt += 1;
      if (attempt === 1) {
        return {
          assistant_message: 'Quel blocage ressentez-vous ?',
          quick_choices: ['Trop grand'],
        };
      }
      if (attempt === 2) {
        return {
          assistant_message: 'Voici deux petits pas et une adaptation.',
          proposed_substeps: ['Lire le plan'],
          proposed_action_adaptation: {
            title: 'Écrire 3 lignes d’accroche',
            description: 'Version allégée.',
            completion_criteria: '3 lignes écrites.',
            estimated_duration_minutes: 10,
          },
        };
      }
      throw new Error('IA indisponible.');
    },
  });

  let tree = await harness.mount();
  findButton(tree, 'Démarrer la session').props.onPress();
  await harness.settle();
  tree = harness.render();

  findButton(tree, 'Besoin d’aide').props.onPress();
  tree = harness.render();
  findInput(tree, 'Votre réponse ou blocage').props.onChangeText('Je bloque');
  tree = harness.render();
  findButton(tree, 'Envoyer à l’assistant').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Quel blocage ressentez-vous ?'));
  assert.equal(harness.calls.updateAction.length, 0);

  // Quick choice advances 1-by-1 without persisting adaptation yet
  findButton(tree, 'Trop grand').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Adaptation proposée : Écrire 3 lignes d’accroche'));
  assert.equal(harness.calls.updateAction.length, 0);

  // Explicit confirmation adds substeps & applies action adaptation
  findButton(tree, 'Ajouter ces sous-étapes temporaires').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('☐ Lire le plan'));

  findButton(tree, 'Appliquer cette adaptation à l’action').props.onPress();
  await harness.settle();
  assert.equal(harness.calls.updateAction.length, 1);
  assert.equal(harness.calls.onUpdated.length, 1);

  // Error does not break session; closing preserves substeps & timer
  findInput(tree, 'Votre réponse ou blocage').props.onChangeText('Autre question');
  tree = harness.render();
  findButton(tree, 'Envoyer à l’assistant').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('IA indisponible.'));

  findButton(tree, 'Fermer l’aide').props.onPress();
  tree = harness.render();
  assert.ok(text(tree).includes('☐ Lire le plan'));
  assert.ok(text(tree).includes('Temps restant : 20:00'));
});

test('#36 timer end displays checked/remaining substeps, AI recommendation or neutral error fallback, and keeps all 3 buttons usable', async () => {
  const harness = createHarness({
    savedSession: {
      id: 'sess-1',
      project_id: projectId,
      action_id: actionId,
      status: 'active',
      planned_duration_minutes: 15,
      elapsed_seconds: 899,
      remaining_seconds: 1,
      substeps: [
        { id: '1', title: 'Fait 1', completed: true },
        { id: '2', title: 'Reste 1', completed: false },
      ],
      started_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:14:59Z',
      paused_at: null,
      completed_at: null,
    },
    timerReviewBehavior: async () => ({
      assistant_message: 'Il reste une sous-étape, continuez 5 minutes.',
      recommendation: 'Continuer',
    }),
  });

  let tree = await harness.mount();
  harness.runTimerEffect();
  harness.tickTimer(1);
  tree = harness.render();

  assert.ok(text(tree).includes('Fin du minuteur'));
  assert.ok(text(tree).includes('Sous-étapes cochées (1) : Fait 1'));
  assert.ok(text(tree).includes('Sous-étapes restantes (1) : Reste 1'));
  // Never auto-executes
  assert.equal(harness.calls.complete.length, 0);
  assert.equal(harness.calls.onExit, 0);

  findInput(
    tree,
    'Bilan rapide de fin de minuteur (facultatif)',
  ).props.onChangeText('Presque fini');
  tree = harness.render();
  findButton(tree, 'Obtenir une recommandation IA').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Recommandation : Continuer'));
  assert.equal(harness.calls.complete.length, 0);

  // All 3 buttons are clickable; user chooses Continuer with adjusted duration
  findInput(
    tree,
    'Nouvelle durée pour continuer (minutes)',
  ).props.onChangeText('5');
  tree = harness.render();
  findButton(tree, 'Continuer').props.onPress();
  await harness.settle();
  tree = harness.render();
  assert.ok(text(tree).includes('Temps restant : 05:00'));
  assert.ok(text(tree).includes('✓ Fait 1'));

  // Neutral error fallback still leaves Terminer à 80 %, Continuer, and Reporter clickable
  const errorHarness = createHarness({
    savedSession: {
      id: 'sess-2',
      project_id: projectId,
      action_id: actionId,
      status: 'active',
      planned_duration_minutes: 15,
      elapsed_seconds: 900,
      remaining_seconds: 0,
      substeps: [{ id: '1', title: 'Fait', completed: true }],
      started_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:15:00Z',
      paused_at: null,
      completed_at: null,
    },
    timerReviewBehavior: async () => {
      throw new Error('Service IA indisponible.');
    },
  });
  let errTree = await errorHarness.mount();
  findButton(errTree, 'Obtenir une recommandation IA').props.onPress();
  await errorHarness.settle();
  errTree = errorHarness.render();
  assert.ok(text(errTree).includes('Service IA indisponible.'));
  findButton(errTree, 'Terminer à 80 %');
  findButton(errTree, 'Continuer');
  findButton(errTree, 'Reporter').props.onPress();
  await errorHarness.settle();
  assert.equal(errorHarness.calls.onExit, 1);
  assert.equal(errorHarness.calls.complete.length, 0);
});
