const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(
  path.resolve('lib/check-in-prompts.ts'),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadPromptModule() {
  const records = new Map();
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => {
      if (specifier === './auth-storage') {
        return {
          authStorage: {
            async getItem(key) {
              return records.get(key) ?? null;
            },
            async setItem(key, value) {
              records.set(key, value);
            },
          },
        };
      }
      return require(specifier);
    },
    loaded,
    loaded.exports,
  );
  return { ...loaded.exports, records };
}

test('the first eligible launch of each day prompts once', async () => {
  const { evaluateCheckInPrompt } = loadPromptModule();
  const firstLaunch = new Date(2026, 4, 12, 8).getTime();
  const initial = evaluateCheckInPrompt(null, 'launch', firstLaunch);

  assert.equal(initial.shouldPrompt, true);
  assert.equal(
    evaluateCheckInPrompt(initial.record, 'launch', firstLaunch + 1000)
      .shouldPrompt,
    false,
  );
  assert.equal(
    evaluateCheckInPrompt(
      initial.record,
      'foreground',
      firstLaunch + 1000,
    ).shouldPrompt,
    false,
  );

  const nextDay = new Date(2026, 4, 13, 8).getTime();
  assert.equal(
    evaluateCheckInPrompt(initial.record, 'launch', nextDay).shouldPrompt,
    true,
  );
});

test('ignore allows one later prompt only after two hours on foreground', async () => {
  const { shouldPromptForCheckIn, dismissCheckInPrompt } =
    loadPromptModule();
  const now = new Date(2026, 4, 12, 8).getTime();

  assert.equal(await shouldPromptForCheckIn('user-a', 'launch', now), true);
  await dismissCheckInPrompt('user-a', now);
  assert.equal(
    await shouldPromptForCheckIn('user-a', 'foreground', now + 1000),
    false,
  );
  assert.equal(
    await shouldPromptForCheckIn(
      'user-a',
      'foreground',
      now + 2 * 60 * 60 * 1000 - 1,
    ),
    false,
  );
  assert.equal(
    await shouldPromptForCheckIn(
      'user-a',
      'launch',
      now + 2 * 60 * 60 * 1000,
    ),
    false,
  );
  assert.equal(
    await shouldPromptForCheckIn(
      'user-a',
      'navigation',
      now + 2 * 60 * 60 * 1000,
    ),
    false,
  );
  assert.equal(
    await shouldPromptForCheckIn(
      'user-a',
      'foreground',
      now + 2 * 60 * 60 * 1000,
    ),
    true,
  );
  assert.equal(
    await shouldPromptForCheckIn(
      'user-a',
      'foreground',
      now + 4 * 60 * 60 * 1000,
    ),
    false,
  );
});

test('prompt storage failures never prevent the application from continuing', async () => {
  const sourceWithFailingStorage = outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', sourceWithFailingStorage)(
    (specifier) => {
      if (specifier === './auth-storage') {
        return {
          authStorage: {
            async getItem() {
              throw new Error('storage unavailable');
            },
            async setItem() {
              throw new Error('storage unavailable');
            },
          },
        };
      }
      return require(specifier);
    },
    loaded,
    loaded.exports,
  );

  const now = new Date(2026, 4, 12, 8).getTime();
  assert.equal(
    await loaded.exports.shouldPromptForCheckIn('user-a', 'launch', now),
    true,
  );
  await loaded.exports.dismissCheckInPrompt('user-a', now);
  assert.equal(
    await loaded.exports.shouldPromptForCheckIn(
      'user-a',
      'foreground',
      now + 2 * 60 * 60 * 1000,
    ),
    true,
  );
  assert.equal(
    await loaded.exports.shouldPromptForCheckIn(
      'user-a',
      'foreground',
      now + 4 * 60 * 60 * 1000,
    ),
    false,
  );
});
