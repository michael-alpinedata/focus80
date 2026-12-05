const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve('lib/project-recommendation.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

function loadModule() {
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (specifier) => require(specifier),
    loaded,
    loaded.exports,
  );
  loaded.exports.clearRecommendationStores();
  return loaded.exports;
}

const p1 = '123e4567-e89b-12d3-a456-426614174001';
const p2 = '123e4567-e89b-12d3-a456-426614174002';
const d1 = { id: 'd1', name: 'Professionnel', is_active: true };
const d2 = { id: 'd2', name: 'Santé & Bien-être', is_active: true };

function makeProject(id, title, overrides = {}) {
  return {
    id,
    title,
    description: '',
    type: 'À finalité',
    life_domain_id: d1.id,
    importance: '',
    deadline: null,
    status: 'Actif',
    life_domain: d1,
    ...overrides,
  };
}

test('#22 returns null recommendation when no active projects exist and ignores Terminé projects', async () => {
  const mod = loadModule();
  const completedOnly = [makeProject(p1, 'Fini', { status: 'Terminé', importance: 'Prioritaire' })];
  const emptyRes = await mod.requestProjectRecommendation({}, { projects: completedOnly });
  assert.equal(emptyRes.recommendation, null);
  assert.match(emptyRes.assistant_message, /Aucun projet actif/i);
});

test('#22 ranks active projects with importance, deadline, progress, today-only check-in, and #84 refusal cooldown', async () => {
  const mod = loadModule();
  const now = new Date('2026-12-05T10:00:00Z');
  const projects = [
    makeProject(p1, 'Projet secondaire', { importance: 'Secondaire' }),
    makeProject(p2, 'Projet prioritaire', {
      importance: 'Prioritaire',
      deadline: '2026-12-07',
      progress: 40,
    }),
  ];
  const yesterdayCheckIn = mod.getTodayCheckIn(
    [{ id: 'c0', energy: 5, mental_states: ['Motivé'], created_at: '2026-12-04T10:00:00Z' }],
    now,
  );
  assert.equal(yesterdayCheckIn, null);

  const first = await mod.requestProjectRecommendation({}, { projects, todayCheckIn: null, now });
  assert.equal(first.recommendation.project_id, p2);
  assert.ok(first.recommendation.justification.includes('Prioritaire'));
  assert.equal(first.recommendation.justification.includes('énergie'), false);

  await mod.recordRecommendationFeedback({}, {
    recommendedProjectId: p2,
    feedbackType: 'dismissed',
  });
  const second = await mod.requestProjectRecommendation({}, { projects, todayCheckIn: null, now });
  assert.equal(second.recommendation.project_id, p1);

  const onlyOne = await mod.requestProjectRecommendation(
    {},
    { projects: [projects[1]], todayCheckIn: null, now },
  );
  assert.equal(onlyOne.recommendation.project_id, p2);
});

test('#38 adapts across 3 axes and persists rest day without altering projects', async () => {
  const mod = loadModule();
  const projects = [makeProject(p1, 'Projet calme', { importance: 'Secondaire' })];

  const noCheckIn = await mod.requestEnergyAdaptation({}, { todayCheckIn: null, projects });
  assert.equal(noCheckIn.adaptation, null);

  const lowEnergy = await mod.requestEnergyAdaptation(
    {},
    {
      todayCheckIn: {
        id: 'c1',
        energy: 1,
        mental_states: ['Stressé'],
        created_at: new Date().toISOString(),
      },
      projects,
    },
  );
  assert.equal(lowEnergy.adaptation.level, 'repos complet');
  assert.equal(lowEnergy.adaptation.action_nature, 'repos');

  const rest = await mod.acceptRestDay({}, '2026-12-05');
  assert.equal(rest.rest_date, '2026-12-05');
  const loaded = await mod.loadTodayRestDay({}, '2026-12-05');
  assert.equal(loaded.id, rest.id);
});

test('#39 evaluates exact global active count 5 vs 6 across domains without blocking', () => {
  const mod = loadModule();
  const fiveProjects = [
    makeProject('1', 'P1', { life_domain_id: d1.id, life_domain: d1 }),
    makeProject('2', 'P2', { life_domain_id: d1.id, life_domain: d1 }),
    makeProject('3', 'P3', { life_domain_id: d1.id, life_domain: d1 }),
    makeProject('4', 'P4', { life_domain_id: d2.id, life_domain: d2 }),
    makeProject('5', 'P5', { life_domain_id: d2.id, life_domain: d2 }),
    makeProject('6', 'Terminé', { status: 'Terminé', life_domain_id: d2.id, life_domain: d2 }),
  ];

  const atFive = mod.evaluatePortfolioBalance(fiveProjects);
  assert.equal(atFive.activeCount, 5);
  assert.equal(atFive.exceedsThreshold, false);

  const sixProjects = [
    ...fiveProjects,
    makeProject('7', 'P6', { life_domain_id: d1.id, life_domain: d1 }),
  ];
  const atSix = mod.evaluatePortfolioBalance(sixProjects);
  assert.equal(atSix.activeCount, 6);
  assert.equal(atSix.exceedsThreshold, true);
  assert.match(atSix.suggestion, /6 projets actifs/i);
  assert.ok(atSix.imbalancedDomains.includes('Santé & Bien-être'));
});
