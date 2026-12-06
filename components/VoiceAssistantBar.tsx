import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  createDefaultRecognitionAdapter,
  createDefaultSynthesisAdapter,
  speakAssistantText,
  startLocalDictation,
  stopAssistantSpeech,
  type SpeechRecognitionAdapter,
  type SpeechSynthesisAdapter,
} from '../lib/voice';

interface VoiceAssistantBarProps {
  assistantText?: string;
  onDictatedText: (text: string) => void;
  recognitionAdapter?: SpeechRecognitionAdapter;
  synthesisAdapter?: SpeechSynthesisAdapter;
}

export default function VoiceAssistantBar({
  assistantText = '',
  onDictatedText,
  recognitionAdapter,
  synthesisAdapter,
}: VoiceAssistantBarProps) {
  const recRef = useRef<SpeechRecognitionAdapter>(
    recognitionAdapter ?? createDefaultRecognitionAdapter(),
  );
  const ttsRef = useRef<SpeechSynthesisAdapter>(
    synthesisAdapter ?? createDefaultSynthesisAdapter(),
  );
  const [dictating, setDictating] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  useEffect(() => {
    const rec = recRef.current;
    if (!rec.addListener) return;
    const subResult = rec.addListener('result', (payload: unknown) => {
      const p = payload as {
        results?: Array<{ transcript?: string }>;
        transcript?: string;
      };
      const transcript =
        p?.results?.[0]?.transcript ??
        (typeof p?.transcript === 'string' ? p.transcript : '');
      if (transcript.trim()) {
        // Populate input for user review/editing; never auto-send (#28).
        onDictatedText(transcript.trim());
      }
    });
    const subEnd = rec.addListener('end', () => {
      setDictating(false);
    });
    const subError = rec.addListener('error', () => {
      setDictating(false);
      setVoiceError(
        'La dictée locale est indisponible. Vous pouvez continuer au clavier.',
      );
    });
    return () => {
      subResult.remove();
      subEnd.remove();
      subError.remove();
    };
  }, [onDictatedText]);

  const toggleDictation = async () => {
    setVoiceError('');
    if (dictating) {
      recRef.current.stop();
      setDictating(false);
      return;
    }
    const res = await startLocalDictation(recRef.current);
    if (!res.ok) {
      setVoiceError(res.error);
      setDictating(false);
      return;
    }
    setDictating(true);
  };

  const handleSpeak = () => {
    setVoiceError('');
    setSpeaking(true);
    const res = speakAssistantText(ttsRef.current, assistantText, {
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: (msg) => {
        setSpeaking(false);
        setVoiceError(msg);
      },
    });
    if (!res.ok) {
      setSpeaking(false);
      setVoiceError(res.error);
    }
  };

  const handleStopSpeak = async () => {
    await stopAssistantSpeech(ttsRef.current);
    setSpeaking(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void toggleDictation()}
          style={styles.button}
        >
          <Text style={styles.buttonText}>
            {dictating ? 'Arrêter la dictée' : 'Dicter un message'}
          </Text>
        </Pressable>
        {assistantText.trim() ? (
          speaking ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleStopSpeak()}
              style={styles.stopButton}
            >
              <Text style={styles.stopText}>Arrêter la lecture</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={handleSpeak}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Écouter la réponse</Text>
            </Pressable>
          )
        ) : null}
      </View>
      {voiceError ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {voiceError}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonText: { color: '#1B4D3E', fontSize: 13, fontWeight: '600' },
  stopButton: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1B4D3E',
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  stopText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  error: { color: '#8A5A12', fontSize: 13, marginTop: 6 },
});
