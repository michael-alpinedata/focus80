const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const src = readFileSync(path.resolve('lib/notifications.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  const deps = {
    'react-native': { Platform: { OS: 'ios' } },
    './project-roadmap-extensions': {
      isProjectLongInterruptionEligible: (p) => p.id === 'p-idle',
    },
  };
  new Function('require', 'module', 'exports', outputText)(
    (s) => deps[s] ?? require(s),
    loaded,
    loaded.exports,
  );
  loaded.exports.clearNotificationDispatchHistory();
  return loaded.exports;
}

test('#29 / #60 excludes system check-in reminders, respects user toggle, avoids nagging, and handles permissions', async () => {
  const mod = loadModule();
  const sent = [];
  const bridge = {
    platform: 'ios',
    requestPermission: async () => true,
    presentNotification: async (title, body) => { sent.push({ title, body }); },
  };
  const settings = { user_id: 'u1', contextual_notifications_enabled: true };

  // #60: never send system check-in reminders
  const checkInRes = await mod.dispatchContextualNotification(
    { kind: 'check_in_reminder', projectId: 'p1', title: 'Check-in' },
    settings,
    { now: 1000, bridge },
  );
  assert.equal(checkInRes.dispatched, false);
  assert.equal(checkInRes.reason, 'check_in_excluded');

  // Reprise notification (#35) sends once, then cooldown prevents nagging
  const candidates = mod.buildLongInterruptionNotifications([
    { id: 'p-idle', title: 'Projet délaissé', status: 'Actif' },
    { id: 'p-recent', title: 'Projet récent', status: 'Actif' },
  ]);
  assert.equal(candidates.length, 1);

  const first = await mod.dispatchContextualNotification(candidates[0], settings, {
    now: 2000,
    bridge,
  });
  assert.equal(first.dispatched, true);
  assert.equal(sent.length, 1);

  const secondTooSoon = await mod.dispatchContextualNotification(candidates[0], settings, {
    now: 3000,
    bridge,
  });
  assert.equal(secondTooSoon.dispatched, false);
  assert.equal(secondTooSoon.reason, 'cooldown_active');

  // Disabled by user
  const disabled = await mod.dispatchContextualNotification(
    { kind: 'contextual_nudge', projectId: 'p2', title: 'Doux', body: '...' },
    { user_id: 'u1', contextual_notifications_enabled: false },
    { now: 4000, bridge },
  );
  assert.equal(disabled.dispatched, false);
  assert.equal(disabled.reason, 'disabled_by_user');

  // Denied permission
  const denied = await mod.dispatchContextualNotification(
    { kind: 'contextual_nudge', projectId: 'p3', title: 'Doux', body: '...' },
    settings,
    {
      now: 5000,
      bridge: { ...bridge, requestPermission: async () => false },
    },
  );
  assert.equal(denied.dispatched, false);
  assert.equal(denied.reason, 'permission_denied');
});
