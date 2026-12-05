const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function transpile(relPath, depsFactory = () => ({})) {
  const src = readFileSync(path.resolve(relPath), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const loaded = { exports: {} };
  const deps = depsFactory();
  new Function('require', 'module', 'exports', outputText)(
    (s) => deps[s] ?? require(s),
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

test('#41 settings persist per user and AI preference proposals apply only after explicit acceptance', async () => {
  const storage = new Map();
  const mod = transpile('lib/user-settings.ts', () => ({
    './auth-storage': {
      authStorage: {
        getItem: async (k) => storage.get(k) ?? null,
        setItem: async (k, v) => { storage.set(k, v); },
      },
    },
  }));
  mod.clearUserSettingsStores();

  const initial = await mod.loadUserSettings({}, 'user-a');
  assert.equal(initial.contextual_notifications_enabled, true);
  assert.equal(initial.interaction_preference, 'Texte');

  const proposal = await mod.createPreferenceProposal({}, 'user-a', {
    setting_key: 'interaction_preference',
    proposed_value: 'Voix',
    explanation: 'Vous utilisez souvent la dictée.',
  });
  assert.equal(proposal.status, 'pending');

  // Not auto-applied!
  const beforeAccept = await mod.loadUserSettings({}, 'user-a');
  assert.equal(beforeAccept.interaction_preference, 'Texte');

  // Dismissing keeps settings unchanged.
  const proposal2 = await mod.createPreferenceProposal({}, 'user-a', {
    setting_key: 'contextual_notifications_enabled',
    proposed_value: 'false',
    explanation: 'Moins de notifications ?',
  });
  await mod.dismissPreferenceProposal({}, 'user-a', proposal2.id);
  assert.equal(
    (await mod.loadUserSettings({}, 'user-a')).contextual_notifications_enabled,
    true,
  );

  // Accepting applies the setting.
  const afterAccept = await mod.acceptPreferenceProposal({}, 'user-a', proposal);
  assert.equal(afterAccept.interaction_preference, 'Voix');
});

test('#26 memory snapshot loads all categories and supports updates and server deletions', async () => {
  const deletedCalls = [];
  const updatedCalls = [];
  const storage = new Map();
  const settingsMod = transpile('lib/user-settings.ts', () => ({
    './auth-storage': {
      authStorage: {
        getItem: async (k) => storage.get(k) ?? null,
        setItem: async (k, v) => { storage.set(k, v); },
      },
    },
  }));
  const mod = transpile('lib/user-memory.ts', () => ({
    './energy-check-ins': {
      loadEnergyCheckIns: async () => [{ id: 'ci1', energy: 4, mental_states: ['Serein'], created_at: '2026-12-05T10:00:00Z' }],
      saveEnergyCheckIn: async () => ({}),
    },
    './project-ideas': {
      loadProjectIdeas: async () => [{ id: 'idea1', project_id: 'p1', content: 'Idée archivée', status: 'Mise de côté', integrated_step_id: null, created_at: '', updated_at: '' }],
    },
    './project-recommendation': {
      loadRecommendationFeedback: async () => [{ id: 'fb1', recommended_project_id: 'p1', chosen_project_id: null, feedback_type: 'dismissed', reason: 'Fatigué', created_at: '' }],
    },
    './projects': {
      loadProjects: async () => [{ id: 'p1', title: 'Projet 1', description: '', type: 'À finalité', life_domain_id: 'd1', importance: '', deadline: null, status: 'Actif', life_domain: { id: 'd1', name: 'Pro', is_active: true } }],
    },
    './user-settings': settingsMod,
  }));

  const client = {
    from(table) {
      return {
        select() {
          return {
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
              order: async () => ({ data: [], error: null }),
            }),
            in() {
              return {
                order: async () => ({
                  data: [
                    { id: 'a1', project_id: 'p1', step_id: 's1', title: 'Fait 80%', description: '', completion_criteria: 'OK', status: 'Terminée', rejection_reason: null, completed_at: '2026-12-05T09:00:00Z' },
                    { id: 'a2', project_id: 'p1', step_id: 's1', title: 'Refusée', description: '', completion_criteria: 'OK', status: 'Refusée', rejection_reason: 'Trop long', completed_at: null },
                  ],
                  error: null,
                }),
              };
            },
          };
        },
        update(payload) {
          return {
            eq: async (_c, id) => {
              updatedCalls.push({ table, payload, id });
              return { error: null };
            },
          };
        },
        delete() {
          return {
            eq: async (_c, id) => {
              deletedCalls.push({ table, id });
              return { error: null };
            },
          };
        },
      };
    },
  };

  const snap = await mod.loadUserMemorySnapshot(client, 'user-a');
  assert.equal(snap.completedActions.length, 1);
  assert.equal(snap.refusedActions.length, 1);
  assert.equal(snap.recommendationFeedback.length, 1);
  assert.equal(snap.sidelinedIdeas.length, 1);
  assert.equal(snap.checkIns.length, 1);

  await mod.updateMemoryRecommendationFeedbackReason(client, 'fb1', 'Nouveau motif');
  assert.deepEqual(updatedCalls[0], {
    table: 'project_recommendation_feedback',
    payload: { reason: 'Nouveau motif' },
    id: 'fb1',
  });

  await mod.deleteMemoryRecommendationFeedback(client, 'fb1');
  assert.deepEqual(deletedCalls[0], {
    table: 'project_recommendation_feedback',
    id: 'fb1',
  });
});
