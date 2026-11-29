const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/energy-check-ins.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  require,
  loaded,
  loaded.exports,
);
const {
  loadEnergyCheckIns,
  MENTAL_STATES,
  saveEnergyCheckIn,
  validateEnergyCheckIn,
} = loaded.exports;

function createMemoryClient() {
  const rows = [];
  let nextId = 1;
  const calls = [];
  const client = {
    from(table) {
      assert.equal(table, 'energy_check_ins');
      return {
        select() {
          return {
            order: async () => ({
              data: rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
              error: null,
            }),
          };
        },
        insert(values) {
          calls.push(['insert', values]);
          return {
            select() {
              return {
                single: async () => {
                  const record = {
                    id: `check-in-${nextId++}`,
                    ...values,
                    created_at: `2026-11-29T12:00:0${nextId}Z`,
                  };
                  rows.push(record);
                  return { data: record, error: null };
                },
              };
            },
          };
        },
        update(values) {
          calls.push(['update', values]);
          return {
            eq(field, id) {
              calls.push(['eq', field, id]);
              return {
                select() {
                  return {
                    single: async () => {
                      const record = rows.find((row) => row.id === id);
                      if (!record) return { data: null, error: new Error('missing') };
                      Object.assign(record, values);
                      return { data: record, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { client, calls, rows };
}

test('check-in validation enforces integer energy from one to five', () => {
  const valid = { energy: 3, mental_states: ['Serein'] };

  assert.equal(validateEnergyCheckIn({ ...valid, energy: 0 }), 'Choisissez une énergie entière entre 1 et 5.');
  assert.equal(validateEnergyCheckIn({ ...valid, energy: 6 }), 'Choisissez une énergie entière entre 1 et 5.');
  assert.equal(validateEnergyCheckIn({ ...valid, energy: 2.5 }), 'Choisissez une énergie entière entre 1 et 5.');
  assert.equal(validateEnergyCheckIn({ ...valid, energy: 1 }), null);
  assert.equal(validateEnergyCheckIn({ ...valid, energy: 5 }), null);
});

test('check-in validation requires one or more known mental states', () => {
  assert.equal(validateEnergyCheckIn({ energy: 3, mental_states: [] }), 'Choisissez au moins un état mental valide.');
  assert.equal(validateEnergyCheckIn({ energy: 3, mental_states: ['Serein', 'Inquiet'] }), 'Choisissez au moins un état mental valide.');
  assert.equal(validateEnergyCheckIn({ energy: 3, mental_states: ['Motivé', 'Stressé'] }), null);
  assert.deepEqual(MENTAL_STATES, ['Serein', 'Motivé', 'Stressé', 'Dispersé', 'Découragé']);
});

test('submissions on the same date create separate records and retain multiple states', async () => {
  const memory = createMemoryClient();
  const first = await saveEnergyCheckIn(memory.client, {
    energy: 2,
    mental_states: ['Motivé', 'Stressé'],
  });
  const second = await saveEnergyCheckIn(memory.client, {
    energy: 4,
    mental_states: ['Serein'],
  });

  assert.notEqual(first.id, second.id);
  assert.equal(first.created_at.slice(0, 10), second.created_at.slice(0, 10));
  assert.deepEqual(first.mental_states, ['Motivé', 'Stressé']);
  assert.equal(memory.calls.filter(([operation]) => operation === 'insert').length, 2);
  assert.deepEqual(await loadEnergyCheckIns(memory.client), [second, first]);
});

test('correction updates an entry without replacing its recorded time and reloads the change', async () => {
  const memory = createMemoryClient();
  const original = await saveEnergyCheckIn(memory.client, {
    energy: 2,
    mental_states: ['Dispersé'],
  });
  const corrected = await saveEnergyCheckIn(
    memory.client,
    { energy: 5, mental_states: ['Serein', 'Motivé'] },
    original.id,
  );
  const reloaded = await loadEnergyCheckIns(memory.client);

  assert.equal(corrected.id, original.id);
  assert.equal(corrected.created_at, original.created_at);
  assert.deepEqual(corrected.mental_states, ['Serein', 'Motivé']);
  assert.deepEqual(reloaded, [corrected]);
  assert.deepEqual(memory.calls.find(([operation]) => operation === 'update')[1], {
    energy: 5,
    mental_states: ['Serein', 'Motivé'],
  });
});
