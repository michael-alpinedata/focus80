const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const source = readFileSync(path.resolve('lib/projects.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
const { loadProjects, resolveImportanceForSave, saveProject, validateProjectInput } = loaded.exports;

function client(result, error = null) {
  const calls = [];
  const terminal = { single: async () => ({ data: result, error }) };
  const query = {
    select: (columns) => { calls.push(['select', columns]); return { order: async (...args) => { calls.push(['order', ...args]); return { data: result, error }; }, single: terminal.single }; },
    insert: (input) => { calls.push(['insert', input]); return { select: query.select }; },
    update: (input) => { calls.push(['update', input]); return { eq: (field, id) => { calls.push(['eq', field, id]); return { select: query.select }; } }; },
  };
  return { client: { from: table => { calls.push(['from', table]); return query; } }, calls };
}
const project = { id: 'p1', title: 'Focus', description: 'Build', type: 'À finalité', life_domain_id: 'd1', importance: 'Important', deadline: null, status: 'Actif', life_domain: { id: 'd1', name: 'Travail', is_active: true } };

test('project create and update persist exact values and return the joined domain', async () => {
  const created = client(project);
  assert.deepEqual(await saveProject(created.client, { title: project.title, description: project.description, type: project.type, life_domain_id: project.life_domain_id, importance: project.importance, deadline: null, status: project.status }), project);
  assert.deepEqual(created.calls[1], ['insert', { title: 'Focus', description: 'Build', type: 'À finalité', life_domain_id: 'd1', importance: 'Important', deadline: null, status: 'Actif' }]);
  const updated = client({ ...project, status: 'Terminé' });
  assert.equal((await saveProject(updated.client, { title: 'Focus', description: 'Build', type: 'Continu', life_domain_id: 'd1', importance: 'Très important', deadline: '2026-12-01', status: 'Terminé' }, 'p1')).status, 'Terminé');
  assert.deepEqual(updated.calls[2], ['eq', 'id', 'p1']);
});

test('project loading and write failures use safe user-facing errors', async () => {
  const good = client([project]);
  assert.deepEqual(await loadProjects(good.client), [project]);
  await assert.rejects(loadProjects(client(null, { message: 'secret' }).client), /Impossible de charger/);
  await assert.rejects(saveProject(client(null, { message: 'secret' }).client, project), /Impossible d’enregistrer/);
});

test('project validation preserves exact types, statuses and optional deadline', () => {
  const valid = { title: 'Focus', description: '', type: 'Continu', life_domain_id: 'd1', importance: '2', deadline: null, status: 'Actif' };
  assert.equal(validateProjectInput(valid), null);
  assert.match(validateProjectInput({ ...valid, title: '  ' }), /titre/i);
  assert.match(validateProjectInput({ ...valid, deadline: '01/12/2026' }), /AAAA-MM-JJ/i);
  assert.match(validateProjectInput({ ...valid, type: 'Pause' }), /type/i);
  assert.match(validateProjectInput({ ...valid, status: 'En pause' }), /statut/i);
});

test('importance stays unchanged until an explicit edit and neutral remains empty', () => {
  assert.equal(resolveImportanceForSave('2', '2', false), '2');
  assert.equal(resolveImportanceForSave('2', 'Important', true), 'Important');
  assert.equal(resolveImportanceForSave('Prioritaire', '', true), '');
  assert.equal(resolveImportanceForSave(undefined, '', false), '');
});

test('project migration scopes ownership and preserves project references to history', () => {
  const sql = readFileSync(path.resolve('supabase/migrations/20261129090000_create_projects.sql'), 'utf8');
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /default auth\.uid\(\)/i);
  assert.match(sql, /users can read their own projects[\s\S]*auth\.uid\(\)[\s\S]*user_id/i);
  assert.match(sql, /type in \('À finalité', 'Continu'\)/);
  assert.match(sql, /status in \('Actif', 'Terminé'\)/);
  assert.match(sql, /references public\.life_domains \(id\) on delete restrict/i);
  assert.doesNotMatch(sql, /grant[^;]*delete/i);
});
