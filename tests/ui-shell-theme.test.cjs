const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SCOPE_FILES = [
  'App.tsx',
  'components/AppNavigation.tsx',
  'components/HomeScreen.tsx',
  'components/CheckInPrompt.tsx',
  'components/OnboardingGuide.tsx',
  'components/VoiceAssistantBar.tsx',
];

function collectPressableElements(relPath) {
  const src = fs.readFileSync(path.resolve(relPath), 'utf8');
  const sf = ts.createSourceFile(
    relPath,
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found = [];
  function visit(node) {
    if (
      ts.isJsxOpeningElement(node) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === 'Pressable'
    ) {
      const hasStyle = node.attributes.properties.some(
        (prop) =>
          ts.isJsxAttribute(prop) &&
          ts.isIdentifier(prop.name) &&
          prop.name.text === 'style',
      );
      found.push({
        hasStyle,
        line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { src, found };
}

test('#100 Calm Focus80 visual palette and responsive layout containers are applied across shell and home', () => {
  const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
  assert.match(appSrc, /#F4F6F1/);
  assert.match(appSrc, /#1B4D3E/);
  assert.match(appSrc, /#DCE5DC/);
  assert.match(appSrc, /#CED9D1/);
  assert.match(appSrc, /maxWidth:\s*880/);
  assert.match(appSrc, /modeButtonActive/);

  const navSrc = fs.readFileSync(path.resolve('components/AppNavigation.tsx'), 'utf8');
  assert.match(navSrc, /maxWidth:\s*880/);
  assert.match(navSrc, /#DCE5DC/);
  assert.match(navSrc, /#1B4D3E/);

  const homeSrc = fs.readFileSync(path.resolve('components/HomeScreen.tsx'), 'utf8');
  assert.match(homeSrc, /maxWidth:\s*680/);
  assert.match(homeSrc, /#F4F6F1/);
  assert.match(homeSrc, /modePillActive/);
  assert.match(homeSrc, /borderRadius:\s*16/);
  assert.match(homeSrc, /borderRadius:\s*12/);
});

test('#100 every Pressable in App, Navigation, Home, CheckInPrompt, OnboardingGuide, and VoiceAssistantBar has explicit style', () => {
  for (const rel of SCOPE_FILES) {
    const { src, found } = collectPressableElements(rel);
    assert.ok(found.length > 0, `${rel} should render Pressables`);
    for (const item of found) {
      assert.equal(
        item.hasStyle,
        true,
        `${rel}:${item.line} has an unstyled <Pressable>`,
      );
    }
    assert.doesNotMatch(
      src,
      /from ['"]\.\.\/lib\/theme['"]|\bPlatform\b/,
      `${rel} must not add unmocked imports`,
    );
  }
});
