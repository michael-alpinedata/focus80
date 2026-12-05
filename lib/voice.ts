import { Platform } from 'react-native';

export interface SpeechRecognitionAdapter {
  platform: 'ios' | 'android' | 'web';
  isRecognitionAvailable: () => boolean;
  supportsOnDeviceRecognition: () => boolean;
  supportsGuaranteedLocalWebRecognition?: () => boolean;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: {
    lang: string;
    interimResults: boolean;
    requiresOnDeviceRecognition: boolean;
    addsPunctuation?: boolean;
  }) => void;
  stop: () => void;
  addListener?: (
    event: 'result' | 'error' | 'end',
    listener: (payload: unknown) => void,
  ) => { remove: () => void };
}

export interface SpeechSynthesisAdapter {
  platform: 'ios' | 'android' | 'web';
  speak: (
    text: string,
    options?: {
      language?: string;
      onDone?: () => void;
      onStopped?: () => void;
      onError?: () => void;
    },
  ) => void;
  stop: () => Promise<void> | void;
}

export interface VoiceCapabilities {
  dictationSupported: boolean;
  ttsSupported: boolean;
  supportsPauseResume: boolean;
}

export const VOICE_ERRORS = {
  PERMISSION_DENIED:
    'L’accès au microphone ou à la reconnaissance vocale a été refusé. Vous pouvez saisir votre message au clavier.',
  RECOGNITION_UNAVAILABLE:
    'La dictée locale sur cet appareil est indisponible. Utilisez la saisie texte.',
  SYNTHESIS_UNAVAILABLE:
    'La lecture vocale est indisponible pour le moment. Le texte reste affiché à l’écran.',
};

function currentPlatform(): 'ios' | 'android' | 'web' {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

export function createDefaultRecognitionAdapter(): SpeechRecognitionAdapter {
  const platform = currentPlatform();
  try {
    // Dynamic require so Node/web fallback works even when native dev-build module isn't linked.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition');
    const rec = mod.ExpoSpeechRecognitionModule ?? mod;
    return {
      platform,
      isRecognitionAvailable: () =>
        typeof rec.isRecognitionAvailable === 'function'
          ? Boolean(rec.isRecognitionAvailable())
          : false,
      supportsOnDeviceRecognition: () =>
        typeof rec.supportsOnDeviceRecognition === 'function'
          ? Boolean(rec.supportsOnDeviceRecognition())
          : false,
      supportsGuaranteedLocalWebRecognition: () => false,
      requestPermissionsAsync: async () => {
        if (typeof rec.requestPermissionsAsync === 'function') {
          const res = await rec.requestPermissionsAsync();
          return { granted: Boolean(res?.granted) };
        }
        return { granted: false };
      },
      start: (options) => {
        // Never persist audio (`recordingOptions` intentionally omitted).
        rec.start({
          lang: options.lang,
          interimResults: options.interimResults,
          requiresOnDeviceRecognition: options.requiresOnDeviceRecognition,
          addsPunctuation: options.addsPunctuation ?? true,
        });
      },
      stop: () => {
        rec.stop();
      },
      addListener: (event, listener) =>
        typeof rec.addListener === 'function'
          ? rec.addListener(event, listener)
          : { remove: () => {} },
    };
  } catch {
    return {
      platform,
      isRecognitionAvailable: () => false,
      supportsOnDeviceRecognition: () => false,
      supportsGuaranteedLocalWebRecognition: () => false,
      requestPermissionsAsync: async () => ({ granted: false }),
      start: () => {},
      stop: () => {},
    };
  }
}

export function createDefaultSynthesisAdapter(): SpeechSynthesisAdapter {
  const platform = currentPlatform();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const speech = require('expo-speech');
    return {
      platform,
      speak: (text, options) => {
        speech.speak(text, {
          language: options?.language ?? 'fr-FR',
          onDone: options?.onDone,
          onStopped: options?.onStopped,
          onError: options?.onError,
        });
      },
      stop: () => speech.stop(),
    };
  } catch {
    return {
      platform,
      speak: (_text, options) => {
        options?.onError?.();
      },
      stop: () => {},
    };
  }
}

export function getVoiceCapabilities(
  rec: SpeechRecognitionAdapter,
): VoiceCapabilities {
  const localWebOk =
    rec.platform === 'web'
      ? Boolean(rec.supportsGuaranteedLocalWebRecognition?.())
      : true;
  const dictationSupported =
    localWebOk &&
    rec.isRecognitionAvailable() &&
    (rec.platform === 'web' || rec.supportsOnDeviceRecognition());

  return {
    dictationSupported,
    ttsSupported: true,
    // Android expo-speech does not support pause/resume reliably (#28/#61).
    supportsPauseResume: rec.platform === 'ios',
  };
}

/**
 * #28: Starts local-first dictation. Never persists audio, never enables
 * network recognition fallback, and never auto-sends on recognition end.
 */
export async function startLocalDictation(
  rec: SpeechRecognitionAdapter,
  options?: { lang?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (rec.platform === 'web' && !rec.supportsGuaranteedLocalWebRecognition?.()) {
    return { ok: false, error: VOICE_ERRORS.RECOGNITION_UNAVAILABLE };
  }

  if (!rec.isRecognitionAvailable()) {
    return { ok: false, error: VOICE_ERRORS.RECOGNITION_UNAVAILABLE };
  }

  if (rec.platform !== 'web' && !rec.supportsOnDeviceRecognition()) {
    return { ok: false, error: VOICE_ERRORS.RECOGNITION_UNAVAILABLE };
  }

  try {
    const perms = await rec.requestPermissionsAsync();
    if (!perms.granted) {
      return { ok: false, error: VOICE_ERRORS.PERMISSION_DENIED };
    }

    rec.start({
      lang: options?.lang ?? 'fr-FR',
      interimResults: true,
      requiresOnDeviceRecognition: true,
      addsPunctuation: true,
    });
    return { ok: true };
  } catch {
    return { ok: false, error: VOICE_ERRORS.RECOGNITION_UNAVAILABLE };
  }
}

export function speakAssistantText(
  tts: SpeechSynthesisAdapter,
  text: string,
  callbacks?: {
    onDone?: () => void;
    onStopped?: () => void;
    onError?: (errorMessage: string) => void;
  },
): { ok: true } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: VOICE_ERRORS.SYNTHESIS_UNAVAILABLE };
  }
  try {
    tts.speak(trimmed, {
      language: 'fr-FR',
      onDone: callbacks?.onDone,
      onStopped: callbacks?.onStopped,
      onError: () => callbacks?.onError?.(VOICE_ERRORS.SYNTHESIS_UNAVAILABLE),
    });
    return { ok: true };
  } catch {
    return { ok: false, error: VOICE_ERRORS.SYNTHESIS_UNAVAILABLE };
  }
}

export async function stopAssistantSpeech(
  tts: SpeechSynthesisAdapter,
): Promise<void> {
  try {
    await tts.stop();
  } catch {
    // Stopping speech should never crash the screen.
  }
}
