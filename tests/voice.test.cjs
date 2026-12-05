const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function transpile(relPath, depsFactory) {
  const src = readFileSync(path.resolve(relPath), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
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

test('#28 enforces local-first on-device recognition, web local guard, permission refusal, and no Android pause promise', async () => {
  const voice = transpile('lib/voice.ts', () => ({
    'react-native': { Platform: { OS: 'android' } },
  }));

  const startCalls = [];
  const iosAdapter = {
    platform: 'ios',
    isRecognitionAvailable: () => true,
    supportsOnDeviceRecognition: () => true,
    requestPermissionsAsync: async () => ({ granted: true }),
    start: (opts) => startCalls.push(opts),
    stop: () => {},
  };
  const okRes = await voice.startLocalDictation(iosAdapter);
  assert.equal(okRes.ok, true);
  assert.equal(startCalls[0].requiresOnDeviceRecognition, true);
  assert.equal('recordingOptions' in startCalls[0], false);

  const deniedRes = await voice.startLocalDictation({
    ...iosAdapter,
    requestPermissionsAsync: async () => ({ granted: false }),
  });
  assert.equal(deniedRes.ok, false);
  assert.match(deniedRes.error, /clavier|microphone/i);

  const webAdapter = {
    ...iosAdapter,
    platform: 'web',
    supportsGuaranteedLocalWebRecognition: () => false,
  };
  const webBlocked = await voice.startLocalDictation(webAdapter);
  assert.equal(webBlocked.ok, false);

  const androidCaps = voice.getVoiceCapabilities({
    ...iosAdapter,
    platform: 'android',
  });
  assert.equal(androidCaps.supportsPauseResume, false);
});

test('#28 VoiceAssistantBar populates dictated text before send without auto-sending and stops TTS playback', async () => {
  const listeners = {};
  const stoppedCalls = [];
  const dictatedTexts = [];
  const element = (type, props, key) => ({ type, props: { ...props, key } });
  const states = [false, false, ''];
  let hookIdx = 0;

  const barMod = transpile('components/VoiceAssistantBar.tsx', () => ({
    react: {
      useEffect: (fn) => { fn(); },
      useRef: (init) => ({ current: init }),
      useState: (init) => {
        const i = hookIdx++;
        if (states[i] === undefined) states[i] = init;
        return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
      },
    },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': {
      Pressable: 'Pressable',
      StyleSheet: { create: (s) => s },
      Text: 'Text',
      View: 'View',
    },
    '../lib/voice': transpile('lib/voice.ts', () => ({
      'react-native': { Platform: { OS: 'ios' } },
    })),
  }));

  const rec = {
    platform: 'ios',
    isRecognitionAvailable: () => true,
    supportsOnDeviceRecognition: () => true,
    requestPermissionsAsync: async () => ({ granted: true }),
    start: () => {},
    stop: () => {},
    addListener: (evt, cb) => {
      listeners[evt] = cb;
      return { remove: () => {} };
    },
  };
  const tts = {
    platform: 'ios',
    speak: () => {},
    stop: async () => { stoppedCalls.push(true); },
  };

  const render = () => {
    hookIdx = 0;
    return barMod.default({
      assistantText: 'Voici une question.',
      onDictatedText: (t) => dictatedTexts.push(t),
      recognitionAdapter: rec,
      synthesisAdapter: tts,
    });
  };

  const getButtons = (node) => {
    if (Array.isArray(node)) return node.flatMap(getButtons);
    if (!node || typeof node !== 'object') return [];
    return [...(node.type === 'Pressable' ? [node] : []), ...getButtons(node.props?.children)];
  };
  const getText = (node) => {
    if (Array.isArray(node)) return node.flatMap(getText);
    if (typeof node === 'string') return [node];
    if (!node || typeof node !== 'object') return [];
    return getText(node.props?.children);
  };

  let tree = render();
  const dictateBtn = getButtons(tree).find((b) => getText(b).join('').includes('Dicter'));
  await dictateBtn.props.onPress();
  listeners.result({ results: [{ transcript: 'Texte dicté à relire' }] });
  listeners.end();
  assert.deepEqual(dictatedTexts, ['Texte dicté à relire']);

  const speakBtn = getButtons(render()).find((b) => getText(b).join('').includes('Écouter'));
  speakBtn.props.onPress();
  const stopBtn = getButtons(render()).find((b) => getText(b).join('').includes('Arrêter la lecture'));
  assert.ok(stopBtn);
  await stopBtn.props.onPress();
  assert.equal(stoppedCalls.length, 1);
});
