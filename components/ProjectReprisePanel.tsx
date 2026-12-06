import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  confirmNextProjectAction,
  type ProjectAction,
} from '../lib/project-actions';
import {
  requestProjectReprise,
  type ProjectRepriseResult,
  type RoadmapExtensionsClient,
} from '../lib/project-roadmap-extensions';
import type { ProjectStep } from '../lib/project-steps';
import type { Project } from '../lib/projects';

interface Props {
  client: RoadmapExtensionsClient;
  project: Project;
  steps: ProjectStep[];
  progress: number | null;
  activeAction: ProjectAction | null;
  onAdoptedAction: () => void | Promise<void>;
  onDismiss: () => void;
}

export default function ProjectReprisePanel({
  client,
  project,
  steps,
  progress,
  activeAction,
  onAdoptedAction,
  onDismiss,
}: Props) {
  const [stage, setStage] = useState<'reconnect' | 'situation' | 'action'>(
    'reconnect',
  );
  const [answer, setAnswer] = useState('');
  const [history, setHistory] = useState<
    Array<{ role: 'user' | 'assistant'; content: string }>
  >([]);
  const [result, setResult] = useState<ProjectRepriseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const completedSteps = steps.filter((s) => s.status === 'Terminée');
  const currentStep = steps.find((s) => s.status === 'En cours') ?? null;

  const askReprise = async (message?: string) => {
    setBusy(true);
    setError('');
    try {
      const next = await requestProjectReprise(
        client,
        project,
        steps,
        message,
        history,
      );
      setResult(next);
      if (message?.trim()) {
        setHistory((prev) => [
          ...prev,
          { role: 'user', content: message.trim() },
          { role: 'assistant', content: next.assistant_message },
        ]);
        setAnswer('');
      }
      setStage(next.question ? 'situation' : 'action');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de préparer la reprise pour le moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!result?.suggested_action || !currentStep || activeAction || busy) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await confirmNextProjectAction(
        client as Parameters<typeof confirmNextProjectAction>[0],
        project.id,
        currentStep.id,
        result.suggested_action,
      );
      await onAdoptedAction();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer cette action de reprise.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Reprise en douceur : {project.title}</Text>
      <Text style={styles.body}>
        Temps 1 — Reconnexion : {project.description || 'Votre projet vous attend sans aucun retard ni jugement.'}
      </Text>
      <Text style={styles.meta}>
        Chemin parcouru : {completedSteps.length} étape(s) terminée(s)
        {progress !== null ? ` • Progression : ${Math.round(progress)} %` : ''}
      </Text>
      {activeAction ? (
        <Text style={styles.meta}>
          Action active prête : {activeAction.title}
        </Text>
      ) : null}

      {stage === 'reconnect' ? (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void askReprise()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryText}>Faire le point en douceur</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setStage('action')}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryText}>Passer directement au projet</Text>
          </Pressable>
        </View>
      ) : null}

      {stage === 'situation' && result ? (
        <View style={styles.box}>
          <Text style={styles.body}>{result.assistant_message}</Text>
          {result.question ? (
            <Text style={styles.title}>
              Temps 2 — Point de situation : {result.question}
            </Text>
          ) : null}
          {result.quick_choices.map((choice) => (
            <Pressable
              key={choice}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void askReprise(choice)}
              style={styles.choiceButton}
            >
              <Text style={styles.secondaryText}>{choice}</Text>
            </Pressable>
          ))}
          <TextInput
            accessibilityLabel="Réponse facultative pour la reprise"
            onChangeText={setAnswer}
            placeholder="Votre réponse (facultative)"
            style={styles.input}
            value={answer}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy || !answer.trim()}
            onPress={() => void askReprise(answer)}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryText}>Répondre</Text>
          </Pressable>
        </View>
      ) : null}

      {stage === 'action' ? (
        <View style={styles.box}>
          <Text style={styles.title}>Temps 3 — Reprise progressive</Text>
          {activeAction ? (
            <Text style={styles.body}>
              Une action active existe déjà (« {activeAction.title} »). Vous pouvez la reprendre telle quelle ou l’adapter depuis le parcours.
            </Text>
          ) : result?.suggested_action ? (
            <>
              <Text style={styles.title}>{result.suggested_action.title}</Text>
              <Text style={styles.body}>{result.suggested_action.description}</Text>
              <Text style={styles.meta}>
                DoD 80 % : {result.suggested_action.completion_criteria}
              </Text>
              {currentStep ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void handleConfirmAction()}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryText}>
                    Accepter cette petite action de reprise
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <Text style={styles.body}>
              Vous pouvez ouvrir librement votre projet quand vous êtes prêt.
            </Text>
          )}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        onPress={onDismiss}
        style={styles.ghostButton}
      >
        <Text style={styles.secondaryText}>Ignorer et ouvrir le projet</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
  },
  heading: { fontSize: 17, fontWeight: '700', color: '#1B4D3E' },
  title: { fontSize: 15, fontWeight: '700', color: '#16231D', marginTop: 8 },
  body: { fontSize: 14, color: '#2A3A32', marginTop: 6, lineHeight: 20 },
  meta: { fontSize: 13, color: '#52635A', marginTop: 4 },
  actions: { marginTop: 10, gap: 8 },
  box: { marginTop: 10 },
  choiceButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: 6,
  },
  input: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    color: '#16231D',
  },
  primaryButton: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 10,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 6,
  },
  secondaryText: { color: '#1B4D3E', fontWeight: '600' },
  ghostButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 8,
  },
  error: { color: '#9B2C2C', marginTop: 8 },
});
