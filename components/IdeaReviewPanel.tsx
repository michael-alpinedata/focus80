import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProjectStep } from '../lib/project-steps';
import {
  integrateIdeaIntoStep,
  loadProjectIdeas,
  requestIdeaReview,
  requestReexamineIdea,
  sidelineIdea,
  type IdeaReviewResult,
  type ProjectIdea,
  type ProjectIdeasClient,
} from '../lib/project-ideas';

interface Props {
  client: ProjectIdeasClient &
    Pick<Partial<SupabaseClient>, 'from' | 'rpc' | 'functions'>;
  projectId: string;
  steps: ProjectStep[];
  initialTab?: 'pending' | 'archived';
  proactiveCandidate?: ProjectIdea | null;
  onIdeasChanged?: () => void | Promise<void>;
  onStepsChanged?: () => void | Promise<void>;
  onClose?: () => void;
}

type DecisionDraftMode = 'existing_step' | 'new_step' | 'sideline';

export default function IdeaReviewPanel({
  client,
  projectId,
  steps,
  initialTab = 'pending',
  proactiveCandidate = null,
  onIdeasChanged,
  onStepsChanged,
  onClose,
}: Props) {
  const [tab, setTab] = useState<'pending' | 'archived'>(
    proactiveCandidate ? 'archived' : initialTab,
  );
  const [ideas, setIdeas] = useState<ProjectIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const [selectedArchivedId, setSelectedArchivedId] = useState<string | null>(
    proactiveCandidate?.id ?? null,
  );
  const [noteInput, setNoteInput] = useState('');
  const [aiResult, setAiResult] = useState<IdeaReviewResult | null>(null);
  const [aiError, setAiError] = useState('');
  const [error, setError] = useState('');

  const [decisionMode, setDecisionMode] =
    useState<DecisionDraftMode>('existing_step');
  const [selectedStepId, setSelectedStepId] = useState('');
  const [newStepName, setNewStepName] = useState('');
  const [newStepDescription, setNewStepDescription] = useState('');

  const eligibleSteps = steps.filter(
    (step) => step.status === 'En cours' || step.status === 'À venir',
  );

  const resetDraft = (idea?: ProjectIdea | null) => {
    setAiResult(null);
    setAiError('');
    setError('');
    setNoteInput('');
    setDecisionMode(eligibleSteps.length ? 'existing_step' : 'new_step');
    setSelectedStepId(eligibleSteps[0]?.id ?? '');
    setNewStepName(idea ? idea.content.slice(0, 80) : '');
    setNewStepDescription('');
  };

  const refreshIdeas = async () => {
    setLoading(true);
    try {
      const loaded = await loadProjectIdeas(client, projectId);
      setIdeas(loaded);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Impossible de charger les idées du projet.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTab(proactiveCandidate ? 'archived' : initialTab);
    setSelectedArchivedId(proactiveCandidate?.id ?? null);
    resetDraft(proactiveCandidate);
    void refreshIdeas();
  }, [client, projectId, initialTab, proactiveCandidate?.id]);

  const pendingIdeas = ideas.filter((item) => item.status === 'En attente');
  const archivedIdeas = ideas.filter((item) => item.status === 'Mise de côté');

  const currentPendingIdea = pendingIdeas[0] ?? null;
  const currentArchivedIdea = selectedArchivedId
    ? archivedIdeas.find((item) => item.id === selectedArchivedId) ??
      (proactiveCandidate?.id === selectedArchivedId
        ? proactiveCandidate
        : null)
    : null;

  const activeIdea =
    tab === 'pending' ? currentPendingIdea : currentArchivedIdea;

  const applyRecommendationToDraft = (
    result: IdeaReviewResult,
    idea: ProjectIdea,
  ) => {
    const rec = result.recommendation;
    setDecisionMode(rec.decision);
    if (rec.decision === 'existing_step') {
      const match = eligibleSteps.find((s) => s.id === rec.target_step_id);
      setSelectedStepId(match?.id ?? eligibleSteps[0]?.id ?? '');
    } else if (rec.decision === 'new_step') {
      setNewStepName(rec.new_step?.name ?? idea.content.slice(0, 80));
      setNewStepDescription(rec.new_step?.description ?? '');
    }
  };

  const handleAnalyzeIdea = async () => {
    if (!activeIdea || analyzing) return;
    setAnalyzing(true);
    setAiError('');
    setError('');
    try {
      const result =
        tab === 'pending'
          ? await requestIdeaReview(
              client,
              projectId,
              activeIdea.id,
              noteInput.trim() || undefined,
            )
          : await requestReexamineIdea(
              client,
              projectId,
              activeIdea.id,
              noteInput.trim() || undefined,
            );
      setAiResult(result);
      applyRecommendationToDraft(result, activeIdea);
    } catch (reviewError) {
      setAiError(
        reviewError instanceof Error
          ? reviewError.message
          : 'L’analyse IA est momentanément indisponible.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmExistingStep = async () => {
    if (!activeIdea || saving) return;
    if (!selectedStepId) {
      setError('Choisissez une étape existante non terminée.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await integrateIdeaIntoStep(client, projectId, activeIdea.id, {
        type: 'existing_step',
        stepId: selectedStepId,
      });
      await refreshIdeas();
      if (tab === 'archived') setSelectedArchivedId(null);
      resetDraft(null);
      await onIdeasChanged?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible d’intégrer cette idée.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmNewStep = async () => {
    if (!activeIdea || saving) return;
    if (!newStepName.trim()) {
      setError('Le nom de la nouvelle étape est requis.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await integrateIdeaIntoStep(client, projectId, activeIdea.id, {
        type: 'new_step',
        name: newStepName,
        description: newStepDescription,
      });
      await refreshIdeas();
      if (tab === 'archived') setSelectedArchivedId(null);
      resetDraft(null);
      await onStepsChanged?.();
      await onIdeasChanged?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de créer cette étape.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSideline = async () => {
    if (!activeIdea || saving) return;
    if (tab === 'archived') {
      // Already in 'Mise de côté': leave intact without deleting or modifying.
      setSelectedArchivedId(null);
      resetDraft(null);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await sidelineIdea(client, projectId, activeIdea.id);
      await refreshIdeas();
      resetDraft(null);
      await onIdeasChanged?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de mettre cette idée de côté.',
      );
    } finally {
      setSaving(false);
    }
  };

  const renderDecisionControls = (idea: ProjectIdea, isArchived: boolean) => (
    <View style={s.card}>
      <Text style={s.title}>{idea.content}</Text>
      <TextInput
        accessibilityLabel={
          isArchived
            ? 'Contexte du réexamen (facultatif)'
            : 'Précision facultative pour l’analyse'
        }
        maxLength={4_000}
        onChangeText={setNoteInput}
        placeholder="Précision facultative"
        style={s.input}
        value={noteInput}
      />
      <Pressable
        accessibilityRole="button"
        disabled={analyzing || saving}
        onPress={() => void handleAnalyzeIdea()}
        style={s.secondaryButton}
      >
        <Text style={s.secondaryButtonText}>
          {analyzing
            ? 'Analyse en cours…'
            : aiError
              ? isArchived
                ? 'Réessayer le réexamen'
                : 'Réessayer l’analyse'
              : isArchived
                ? 'Demander le réexamen IA'
                : 'Analyser avec l’IA'}
        </Text>
      </Pressable>

      {aiError ? (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {aiError}
        </Text>
      ) : null}

      {aiResult ? (
        <View style={s.notice}>
          <Text style={s.title}>
            Recommandation IA :{' '}
            {aiResult.recommendation.decision === 'existing_step'
              ? 'Intégrer à une étape existante'
              : aiResult.recommendation.decision === 'new_step'
                ? 'Créer une nouvelle étape (« À venir »)'
                : isArchived
                  ? 'Laisser de côté'
                  : 'Mettre de côté'}
          </Text>
          <Text>{aiResult.assistant_message}</Text>
          <Text style={s.muted}>{aiResult.recommendation.reason}</Text>
        </View>
      ) : null}

      <Text style={s.subheading}>Votre décision (confirmation requise)</Text>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: decisionMode === 'existing_step' }}
          onPress={() => setDecisionMode('existing_step')}
          style={[s.secondaryButton, decisionMode === 'existing_step' && s.pillActive]}
        >
          <Text style={[s.secondaryButtonText, decisionMode === 'existing_step' && s.pillActiveText]}>
            {decisionMode === 'existing_step' ? '✓ ' : ''}
            Étape existante
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: decisionMode === 'new_step' }}
          onPress={() => {
            setDecisionMode('new_step');
            if (!newStepName.trim()) setNewStepName(idea.content.slice(0, 80));
          }}
          style={[s.secondaryButton, decisionMode === 'new_step' && s.pillActive]}
        >
          <Text style={[s.secondaryButtonText, decisionMode === 'new_step' && s.pillActiveText]}>
            {decisionMode === 'new_step' ? '✓ ' : ''}
            Nouvelle étape
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: decisionMode === 'sideline' }}
          onPress={() => setDecisionMode('sideline')}
          style={[s.secondaryButton, decisionMode === 'sideline' && s.pillActive]}
        >
          <Text style={[s.secondaryButtonText, decisionMode === 'sideline' && s.pillActiveText]}>
            {decisionMode === 'sideline' ? '✓ ' : ''}
            {isArchived ? 'Laisser de côté' : 'Mettre de côté'}
          </Text>
        </Pressable>
      </View>

      {decisionMode === 'existing_step' ? (
        <View style={s.section}>
          {eligibleSteps.length ? (
            eligibleSteps.map((step) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: selectedStepId === step.id }}
                key={step.id}
                onPress={() => setSelectedStepId(step.id)}
                style={[s.choiceRow, selectedStepId === step.id && s.choiceRowSelected]}
              >
                <Text style={[s.secondaryButtonText, selectedStepId === step.id && s.pillActiveText]}>
                  {selectedStepId === step.id ? '✓ ' : ''}
                  {step.name} — {step.status}
                </Text>
              </Pressable>
            ))
          ) : (
            <Text style={s.muted}>
              Aucune étape en cours ou à venir disponible. Choisissez une nouvelle
              étape ou mettez l’idée de côté.
            </Text>
          )}
          {eligibleSteps.length ? (
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleConfirmExistingStep()}
              style={s.primaryButton}
            >
              <Text style={s.primaryButtonText}>
                {isArchived
                  ? 'Confirmer la réintégration dans cette étape'
                  : 'Confirmer l’intégration dans cette étape'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {decisionMode === 'new_step' ? (
        <View style={s.section}>
          <TextInput
            accessibilityLabel="Nom de la nouvelle étape pour cette idée"
            onChangeText={setNewStepName}
            placeholder="Nom de la nouvelle étape (À venir)"
            style={s.input}
            value={newStepName}
          />
          <TextInput
            accessibilityLabel="Description de la nouvelle étape pour cette idée (facultative)"
            multiline
            onChangeText={setNewStepDescription}
            placeholder="Description (facultative)"
            style={[s.input, s.multiline]}
            value={newStepDescription}
          />
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void handleConfirmNewStep()}
            style={s.primaryButton}
          >
            <Text style={s.primaryButtonText}>
              {isArchived
                ? 'Confirmer la nouvelle étape et réintégrer'
                : 'Confirmer la nouvelle étape et intégrer'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {decisionMode === 'sideline' ? (
        <View style={s.section}>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void handleConfirmSideline()}
            style={s.primaryButton}
          >
            <Text style={s.primaryButtonText}>
              {isArchived
                ? 'Confirmer de laisser de côté'
                : 'Confirmer la mise de côté'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {isArchived ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSelectedArchivedId(null);
            resetDraft(null);
          }}
          style={s.secondaryButton}
        >
          <Text style={s.secondaryButtonText}>Ignorer le réexamen</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <ScrollView accessibilityLabel="Revue des idées du projet" style={s.box}>
      <Text style={s.heading}>Idées du projet</Text>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: tab === 'pending' }}
          onPress={() => {
            setTab('pending');
            setSelectedArchivedId(null);
            resetDraft(pendingIdeas[0] ?? null);
          }}
          style={[s.secondaryButton, tab === 'pending' && s.pillActive]}
        >
          <Text style={[s.secondaryButtonText, tab === 'pending' && s.pillActiveText]}>
            {tab === 'pending' ? '✓ ' : ''}
            En attente ({pendingIdeas.length})
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: tab === 'archived' }}
          onPress={() => {
            setTab('archived');
            setSelectedArchivedId(null);
            resetDraft(null);
          }}
          style={[s.secondaryButton, tab === 'archived' && s.pillActive]}
        >
          <Text style={[s.secondaryButtonText, tab === 'archived' && s.pillActiveText]}>
            {tab === 'archived' ? '✓ ' : ''}
            Mises de côté ({archivedIdeas.length})
          </Text>
        </Pressable>
      </View>

      {loading ? <Text>Chargement des idées…</Text> : null}

      {tab === 'pending' ? (
        currentPendingIdea ? (
          <View>
            <Text style={s.muted}>
              Idée en attente (1 sur {pendingIdeas.length})
            </Text>
            {renderDecisionControls(currentPendingIdea, false)}
          </View>
        ) : (
          <Text style={s.muted}>Aucune idée en attente pour ce projet.</Text>
        )
      ) : currentArchivedIdea ? (
        <View>
          <Text style={s.muted}>Réexamen d’une idée mise de côté</Text>
          {renderDecisionControls(currentArchivedIdea, true)}
        </View>
      ) : archivedIdeas.length ? (
        <View>
          {archivedIdeas.map((idea) => (
            <View key={idea.id} style={s.card}>
              <Text>{idea.content}</Text>
              <Pressable
                accessibilityLabel={`Réexaminer ${idea.content}`}
                accessibilityRole="button"
                onPress={() => {
                  setSelectedArchivedId(idea.id);
                  resetDraft(idea);
                }}
                style={s.secondaryButton}
              >
                <Text style={s.secondaryButtonText}>Réexaminer</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <Text style={s.muted}>Aucune idée mise de côté.</Text>
      )}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      ) : null}

      {onClose ? (
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={s.secondaryButton}
        >
          <Text style={s.secondaryButtonText}>Fermer la revue des idées</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  box: {
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
  },
  heading: { fontSize: 18, fontWeight: '700', color: '#16231D', marginBottom: 6 },
  subheading: { fontSize: 15, fontWeight: '700', color: '#1B4D3E', marginTop: 10 },
  title: { fontWeight: '600', color: '#16231D', marginBottom: 4 },
  muted: { color: '#52635A', marginVertical: 4 },
  card: { paddingVertical: 10, borderBottomWidth: 1, borderColor: '#E7EEE8' },
  section: { marginTop: 8 },
  notice: {
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#F3F8F4',
    borderRadius: 12,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  choiceRow: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    marginTop: 6,
  },
  choiceRowSelected: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  input: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginVertical: 6,
    color: '#16231D',
  },
  multiline: { minHeight: 80, paddingVertical: 10, textAlignVertical: 'top' },
  primaryButton: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#1B4D3E',
    borderRadius: 12,
    marginTop: 8,
  },
  primaryButtonText: { color: '#FFFFFF', textAlign: 'center', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    borderRadius: 12,
    marginTop: 4,
  },
  secondaryButtonText: { color: '#1B4D3E', fontWeight: '600' },
  pillActive: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  pillActiveText: { fontWeight: '700', color: '#1B4D3E' },
  error: { color: '#9B2C2C', marginTop: 8 },
});
