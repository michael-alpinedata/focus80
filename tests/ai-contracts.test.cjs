const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const contractsSrc = readFileSync(path.resolve('lib/ai-gateway-contracts.ts'), 'utf8');
const { outputText } = ts.transpileModule(contractsSrc, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, mod, mod.exports);

test('API contracts document and expose every route invoked by frontend modules', () => {
  const routes = mod.exports.AI_GATEWAY_ROUTES;
  const doc = readFileSync(path.resolve('_docs/ai-integration.md'), 'utf8');
  const libFiles = [
    'lib/project-intake.ts',
    'lib/project-roadmap-ai.ts',
    'lib/project-actions-ai.ts',
    'lib/project-ideas.ts',
    'lib/work-sessions.ts',
    'lib/project-recommendation.ts',
    'lib/project-roadmap-extensions.ts',
    'lib/dashboard.ts',
  ].map((file) => readFileSync(path.resolve(file), 'utf8')).join('\n');

  const routeSlugs = Object.values(routes);
  assert.equal(routeSlugs.length, 17);

  for (const [op, slug] of Object.entries(routes)) {
    assert.ok(doc.includes(`/functions/v1/${slug}`), `Missing ${slug} in _docs/ai-integration.md`);
    assert.ok(doc.includes(op), `Missing operation ${op} in _docs/ai-integration.md`);
    assert.ok(libFiles.includes(slug), `Unused route ${slug} in frontend lib/`);
  }
});
