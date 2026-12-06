import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  confirmProjectClosure,
  requestProjectClosureReview,
  type ProjectClosureReviewResult,
  type RoadmapExtensionsClient,
} from '../lib/project-roadmap-extensions';
import { saveProjectStep, type ProjectStep } from '../lib/project-steps';
import type { Project } from '../lib/projects';

interface Props {
  client: RoadmapExtensionsClient;
  project: Project;
  steps: ProjectStep[];
  onClosed: () => void | Promise<void>;
  onAdjusted: () => void | Promise<void>;
  onKeepActive: () => void;
}

export default function ProjectClosurePanel({
  client,
  project,
  steps,
  onClosed,
  onAdjusted,
  onKeepActive,
}: Props) {
  const [note, setNote] = useState('');
  const [review, setReview] = useState<ProjectClosureReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const runReview = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestProjectClosureReview(
        client,
        project,
        steps,
        note,
      );
      setReview(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Bilan IA indisponible. Vous pouvez tout de même confirmer la clôture manuellement.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClosure = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await confirmProjectClosure(client, project.id);
      await onClosed();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de clôturer ce projet.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddAdjustment = async () => {
    if (!review?.suggested_adjustment_step || busy) return;
    setBusy(true);
    setError('');
    try {
      await saveProjectStep(client as Parameters<typeof saveProjectStep>[0], {
        project_id: project.id,
        name: review.suggested_adjustment_step.name || 'Ajustement final',
        description: review.suggested_adjustment_step.description,
        milestone_date: null,
        status: 'En cours',
      });
      await onAdjusted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’ajouter cette étape d’ajustement.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Bilan final du projet</Text>
      <Text style={styles.body}>
        Toutes les étapes sont terminées. Faites le point avant de confirmer la clôture définitive du projet.
      </Text>
      <TextInput
        accessibilityLabel="Votre ressenti ou ajustement éventuel"
        onChangeText={setNote}
        placeholder="Le résultat attendu est-il atteint ? (facultatif)"
        style={styles.input}
        value={note}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void runReview()}
        style={styles.secondaryButton}
      >
        <Text style={styles.secondaryText}>
          {busy ? 'Analyse…' : 'Faire le bilan avec l’IA'}
        </Text>
      </Pressable>

      {review ? (
        <View style={styles.reviewBox}>
          <Text style={styles.body}>{review.assistant_message}</Text>
          {review.suggested_adjustment_step ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleAddAdjustment()}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryText}>
                Ajouter l’étape d’ajustement : {review.suggested_adjustment_step.name}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void handleConfirmClosure()}
        style={styles.primaryButton}
      >
        <Text style={styles.primaryText}>Confirmer la clôture du projet</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onKeepActive}
        style={styles.ghostButton}
      >
        <Text style={styles.secondaryText}>Laisser ce projet Actif</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
  },
  heading: { fontSize: 17, fontWeight: '700', color: '#1B4D3E' },
  body: { marginTop: 6, fontSize: 14, color: '#2A3A32', lineHeight: 20 },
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
  reviewBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#F3F8F4',
  },
  primaryButton: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 12,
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
    marginTop: 10,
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
