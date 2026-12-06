import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  applyValidatedDeadlines,
  applyRoadmapRevisionSteps,
  hasMilestoneAfterDeadline,
  requestDeadlineProposal,
  requestRoadmapRevision,
  type DeadlineProposalResult,
  type RoadmapExtensionsClient,
  type RoadmapRevisionStepProposal,
} from '../lib/project-roadmap-extensions';
import type { ProjectStep } from '../lib/project-steps';
import type { Project } from '../lib/projects';

interface Props {
  client: RoadmapExtensionsClient;
  project: Project;
  steps: ProjectStep[];
  onUpdated: () => void | Promise<void>;
}

export default function ProjectDeadlinesAndRevisionPanel({
  client,
  project,
  steps,
  onUpdated,
}: Props) {
  const [deadlineProposal, setDeadlineProposal] =
    useState<DeadlineProposalResult | null>(null);
  const [globalDeadlineDraft, setGlobalDeadlineDraft] = useState<string>('');
  const [stepMilestoneDrafts, setStepMilestoneDrafts] = useState<
    Record<string, string>
  >({});

  const [revisionMessage, setRevisionMessage] = useState('');
  const [revisionSteps, setRevisionSteps] = useState<
    RoadmapRevisionStepProposal[] | null
  >(null);
  const [revisionAssistantMessage, setRevisionAssistantMessage] = useState('');
  const [selectedRevisionIndices, setSelectedRevisionIndices] = useState<
    number[]
  >([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const openSteps = steps.filter((s) => s.status !== 'Terminée');

  const handleRequestDeadlines = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await requestDeadlineProposal(client, project, steps);
      setDeadlineProposal(res);
      setGlobalDeadlineDraft(res.proposal?.deadline ?? '');
      const nextDrafts: Record<string, string> = {};
      for (const step of openSteps) {
        const match = res.proposal?.step_milestones.find(
          (m) => m.step_name === step.name,
        );
        nextDrafts[step.id] = match?.milestone_date ?? step.milestone_date ?? '';
      }
      setStepMilestoneDrafts(nextDrafts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de proposer des échéances.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDeadlines = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const normalizedMilestones: Record<string, string | null> = {};
      for (const step of openSteps) {
        const val = (stepMilestoneDrafts[step.id] ?? '').trim();
        normalizedMilestones[step.id] = val || null;
      }
      await applyValidatedDeadlines(client, project, steps, {
        globalDeadline: globalDeadlineDraft.trim() || null,
        stepMilestones: normalizedMilestones,
      });
      setDeadlineProposal(null);
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer ces échéances.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRequestRevision = async () => {
    if (busy || !revisionMessage.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await requestRoadmapRevision(
        client,
        project.id,
        steps,
        revisionMessage,
      );
      setRevisionAssistantMessage(res.assistant_message);
      const nextSteps = res.proposal?.steps ?? [];
      setRevisionSteps(nextSteps);
      setSelectedRevisionIndices(nextSteps.map((_, idx) => idx));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de réviser le parcours.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRevision = async (mode: 'bulk' | 'selected') => {
    if (!revisionSteps || busy) return;
    setBusy(true);
    setError('');
    try {
      const toApply =
        mode === 'bulk'
          ? revisionSteps
          : revisionSteps.filter((_, idx) =>
              selectedRevisionIndices.includes(idx),
            );
      await applyRoadmapRevisionSteps(client, project.id, steps, toApply);
      setRevisionSteps(null);
      setRevisionMessage('');
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’appliquer cette révision.',
      );
    } finally {
      setBusy(false);
    }
  };

  const milestoneConflictWarning = hasMilestoneAfterDeadline(
    globalDeadlineDraft.trim() || null,
    Object.values(stepMilestoneDrafts).map((v) => v.trim() || null),
  );

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Échéances et révision du parcours</Text>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void handleRequestDeadlines()}
        style={styles.secondaryButton}
      >
        <Text style={styles.secondaryText}>
          Proposer des échéances et jalons avec l’IA
        </Text>
      </Pressable>

      {deadlineProposal ? (
        <View style={styles.box}>
          <Text style={styles.body}>{deadlineProposal.assistant_message}</Text>
          <Text style={styles.label}>Échéance globale (facultative)</Text>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel="Échéance globale proposée"
              onChangeText={setGlobalDeadlineDraft}
              placeholder="AAAA-MM-JJ ou vide"
              style={[styles.input, styles.flexInput]}
              value={globalDeadlineDraft}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setGlobalDeadlineDraft('')}
              style={styles.clearBtn}
            >
              <Text style={styles.secondaryText}>Supprimer</Text>
            </Pressable>
          </View>

          {openSteps.map((step) => (
            <View key={step.id} style={styles.stepRow}>
              <Text style={styles.label}>Jalon pour {step.name}</Text>
              <View style={styles.row}>
                <TextInput
                  accessibilityLabel={`Jalon proposé pour ${step.name}`}
                  onChangeText={(val) =>
                    setStepMilestoneDrafts((prev) => ({
                      ...prev,
                      [step.id]: val,
                    }))
                  }
                  placeholder="AAAA-MM-JJ ou vide"
                  style={[styles.input, styles.flexInput]}
                  value={stepMilestoneDrafts[step.id] ?? ''}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    setStepMilestoneDrafts((prev) => ({
                      ...prev,
                      [step.id]: '',
                    }))
                  }
                  style={styles.clearBtn}
                >
                  <Text style={styles.secondaryText}>Supprimer</Text>
                </Pressable>
              </View>
            </View>
          ))}

          {milestoneConflictWarning ? (
            <Text style={styles.warning}>
              Information : au moins un jalon est postérieur à l’échéance globale (vous restez libre de conserver ces dates).
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void handleSaveDeadlines()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryText}>Enregistrer les dates validées</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDeadlineProposal(null)}
            style={styles.ghostButton}
          >
            <Text style={styles.secondaryText}>Annuler</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.box}>
        <Text style={styles.label}>Réviser le parcours en cours de projet</Text>
        <TextInput
          accessibilityLabel="Préciser la révision souhaitée"
          onChangeText={setRevisionMessage}
          placeholder="Ex. : simplifier les prochaines étapes"
          style={styles.input}
          value={revisionMessage}
        />
        <Pressable
          accessibilityRole="button"
          disabled={busy || !revisionMessage.trim()}
          onPress={() => void handleRequestRevision()}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>
            Demander une révision IA du parcours
          </Text>
        </Pressable>

        {revisionSteps ? (
          <View style={styles.box}>
            <Text style={styles.body}>{revisionAssistantMessage}</Text>
            {revisionSteps.map((step, index) => {
              const checked = selectedRevisionIndices.includes(index);
              return (
                <View key={`rev-${index}`} style={styles.stepRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    onPress={() =>
                      setSelectedRevisionIndices((prev) =>
                        checked
                          ? prev.filter((i) => i !== index)
                          : [...prev, index],
                      )
                    }
                    style={[styles.checkboxRow, checked && styles.checkboxRowSelected]}
                  >
                    <Text style={styles.checkboxLabel}>
                      {checked ? '☑' : '☐'} [{step.action}] {step.name}
                    </Text>
                  </Pressable>
                  <TextInput
                    accessibilityLabel={`Retoucher étape révisée ${index + 1}`}
                    onChangeText={(val) =>
                      setRevisionSteps((prev) =>
                        prev
                          ? prev.map((item, i) =>
                              i === index ? { ...item, name: val } : item,
                            )
                          : null,
                      )
                    }
                    style={styles.input}
                    value={step.name}
                  />
                </View>
              );
            })}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleApplyRevision('bulk')}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryText}>Valider en bloc</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleApplyRevision('selected')}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryText}>
                Valider les étapes sélectionnées
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setRevisionSteps(null)}
              style={styles.ghostButton}
            >
              <Text style={styles.secondaryText}>Refuser la révision</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
  },
  heading: { fontSize: 16, fontWeight: '700', color: '#16231D' },
  label: { fontSize: 14, fontWeight: '600', color: '#16231D', marginTop: 8 },
  body: { fontSize: 14, color: '#2A3A32', marginTop: 6, lineHeight: 20 },
  warning: { fontSize: 13, color: '#8a5a00', marginTop: 8 },
  box: { marginTop: 10 },
  stepRow: { marginTop: 8 },
  checkboxRow: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  checkboxRowSelected: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  checkboxLabel: { fontSize: 14, fontWeight: '600', color: '#1B4D3E' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  input: {
    minHeight: 44,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 6,
    color: '#16231D',
  },
  flexInput: { flex: 1, marginTop: 0 },
  clearBtn: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    borderRadius: 12,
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
    marginTop: 8,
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
    marginTop: 6,
  },
  error: { color: '#9B2C2C', marginTop: 8 },
});
