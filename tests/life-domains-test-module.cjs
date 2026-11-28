const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/life-domains.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const lifeDomainsModule = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  require,
  lifeDomainsModule,
  lifeDomainsModule.exports,
);

module.exports = lifeDomainsModule.exports;
