import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  requestRoadmapProposal,
  type RoadmapMessage,
  type RoadmapProposalStep,
} from '../lib/project-roadmap-ai';
import {
  completeProjectStep,
  ConfirmedStepsSaveError,
  loadProjectProgress,
  loadProjectSteps,
  reorderProjectSteps,
  saveConfirmedProjectSteps,
  saveProjectStep,
  type ProjectStep,
  type StepStatus,
} from '../lib/project-steps';
import {
  requestReplacementActionProposal,
  requestNextActionProposal,
  type NextActionProposal,
} from '../lib/project-actions-ai';
import {
  createManualProjectAction,
  confirmNextProjectAction,
  loadActiveProjectAction,
  refuseNextProjectAction,
  type ProjectAction,
} from '../lib/project-actions';

interface Props {
  client: Pick<SupabaseClient, 'from' | 'rpc' | 'functions'>;
  projectId: string;
  projectTitle?: string;
  projectDescription?: string;
}

const statuses: StepStatus[] = ['À venir', 'En cours', 'Terminée'];

function initialProposalMessage(title: string, description: string): string {
  const projectTitle = title.trim().slice(0, 300);
  const introduction = `Projet : ${projectTitle}\nDescription : `;
  const conclusion = '\n\nProposez un parcours initial adapté à ce projet.';
  const remaining = Math.max(0, 4_000 - introduction.length - conclusion.length);
  return `${introduction}${description.trim().slice(0, remaining)}${conclusion}`;
}

function historyContent(value: string): string {
  return value.slice(0, 1_200);
}

export default function ProjectRoadmap({
  client,
  projectId,
  projectTitle = '',
  projectDescription = '',
}: Props) {
  const [steps, setSteps] = useState<ProjectStep[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [editing, setEditing] = useState<ProjectStep | null | undefined>();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [milestone, setMilestone] = useState('');
  const [status, setStatus] = useState<StepStatus>('À venir');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [aiMode, setAiMode] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiHistory, setAiHistory] = useState<RoadmapMessage[]>([]);
  const [assistantMessage, setAssistantMessage] = useState('');
  const [proposal, setProposal] = useState<RoadmapProposalStep[] | null>(null);
  const [reworkMessage, setReworkMessage] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [persistenceStarted, setPersistenceStarted] = useState(false);
  const [activeAction, setActiveAction] = useState<ProjectAction | null>(null);
  const [actionsLoaded, setActionsLoaded] = useState(false);
  const [nextActionProposal, setNextActionProposal] =
    useState<NextActionProposal | null>(null);
  const [nextActionAssistantMessage, setNextActionAssistantMessage] = useState('');
  const [nextActionMessage, setNextActionMessage] = useState('');
  const [nextActionSaving, setNextActionSaving] = useState(false);
  const [editingNextAction, setEditingNextAction] = useState(false);
  const [nextActionTitle, setNextActionTitle] = useState('');
  const [nextActionDescription, setNextActionDescription] = useState('');
  const [manualActionOpen, setManualActionOpen] = useState(false);
  const [manualActionSaving, setManualActionSaving] = useState(false);
  const [manualActionTitle, setManualActionTitle] = useState('');
  const [manualActionDescription, setManualActionDescription] = useState('');
  const [manualActionCriteria, setManualActionCriteria] = useState('');
  const [manualActionStepId, setManualActionStepId] = useState('');
  const [manualActionNewStep, setManualActionNewStep] = useState(false);
  const [manualStepName, setManualStepName] = useState('');
  const [manualStepDescription, setManualStepDescription] = useState('');
  const [nextActionRejectionReason, setNextActionRejectionReason] = useState('');
  const [replacementPending, setReplacementPending] = useState(false);

  const refresh = useCallback(async (): Promise<ProjectStep[] | null> => {
    try {
      const [nextSteps, currentAction] = await Promise.all([
        loadProjectSteps(client, projectId),
        loadActiveProjectAction(client, projectId),
      ]);
      setSteps(nextSteps);
      setActiveAction(currentAction);
      setActionsLoaded(true);
      try {
        setProgress(await loadProjectProgress(client, projectId));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Impossible de charger la progression.');
      }
      return nextSteps;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger le parcours.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [client, projectId]);

  useEffect(() => {
    setActionsLoaded(false);
    setActiveAction(null);
    setNextActionProposal(null);
    setNextActionAssistantMessage('');
    setNextActionMessage('');
    setNextActionRejectionReason('');
    setReplacementPending(false);
    setEditingNextAction(false);
    setManualActionOpen(false);
    void refresh();
  }, [refresh]);

  const open = (step?: ProjectStep) => {
    setEditing(step ?? null);
    setName(step?.name ?? '');
    setDescription(step?.description ?? '');
    setMilestone(step?.milestone_date ?? '');
    setStatus(step?.status ?? 'À venir');
    setError('');
  };

  const save = async () => {
    try {
      await saveProjectStep(
        client,
        {
          project_id: projectId,
          name,
          description,
          milestone_date: milestone,
          status,
        },
        editing?.id,
      );
      setEditing(undefined);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer cette étape.');
    }
  };

  const move = async (index: number, delta: number) => {
    const target = index + delta;
    if (
      target < 0 ||
      target >= steps.length ||
      steps[index].status === 'Terminée' ||
      steps[target].status === 'Terminée'
    ) return;
    const reordered = [...steps];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    try {
      await reorderProjectSteps(client, projectId, reordered.map(step => step.id));
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de réordonner le parcours.');
    }
  };

  const startProposal = () => {
    setAiHistory([]);
    setAssistantMessage('');
    setProposal(null);
    setPersistenceStarted(false);
    setAiMessage(initialProposalMessage(projectTitle, projectDescription));
    setAiMode(true);
    setError('');
  };

  const proposalHistory = (steps: RoadmapProposalStep[]): RoadmapMessage => ({
    role: 'assistant',
    content: `Parcours proposé : ${steps.map((step, index) =>
      `${index + 1}. ${step.name}${step.description ? ` — ${step.description}` : ''}${step.milestone_date ? ` (${step.milestone_date})` : ''}`,
    ).join('; ')}`.slice(0, 1_200),
  });

  const requestProposal = async (
    message: string,
    history: RoadmapMessage[] = aiHistory,
  ) => {
    setAiSaving(true);
    setError('');
    try {
      const result = await requestRoadmapProposal(
        client,
        projectId,
        message,
        history,
      );
      setAssistantMessage(result.assistant_message);
      setAiHistory(previous => [
        ...previous,
        { role: 'user', content: historyContent(message.trim()) },
        { role: 'assistant', content: result.assistant_message },
      ]);
      setProposal(result.proposal?.steps ?? null);
      setAiMessage('');
      setReworkMessage('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de proposer un parcours.');
    } finally {
      setAiSaving(false);
    }
  };

  const updateProposalStep = (
    index: number,
    field: keyof RoadmapProposalStep,
    value: string,
  ) => {
    setProposal(previous => previous?.map((step, stepIndex) =>
      stepIndex === index
        ? { ...step, [field]: field === 'milestone_date' ? value || null : value }
        : step,
    ) ?? null);
  };

  const approveProposal = async () => {
    if (!proposal?.length) return;
    setAiSaving(true);
    setError('');
    try {
      const savedSteps = await saveConfirmedProjectSteps(client, projectId, proposal);
      setSteps(savedSteps);
      await refresh();
      setProposal(null);
      setAiMode(false);
      setAiHistory([]);
      setAssistantMessage('');
      setPersistenceStarted(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer le parcours.');
      if (e instanceof ConfirmedStepsSaveError && e.persistenceStarted) {
        setPersistenceStarted(true);
      }
      const savedSteps = await refresh();
      if (savedSteps?.length) setPersistenceStarted(true);
    } finally {
      setAiSaving(false);
    }
  };

  const abandonProposal = () => {
    setAiMode(false);
    setAiHistory([]);
    setAssistantMessage('');
    setProposal(null);
    setPersistenceStarted(false);
    setError('');
  };

  const currentSteps = steps.filter(step => step.status === 'En cours');
  const currentStep = currentSteps.length === 1 ? currentSteps[0] : null;

  const requestNextAction = async () => {
    if (!currentStep || activeAction || nextActionProposal) return;
    setNextActionSaving(true);
    setError('');
    try {
      const result = replacementPending
        ? await requestReplacementActionProposal(client, projectId, currentStep.id)
        : await requestNextActionProposal(
          client,
          projectId,
          currentStep.id,
          nextActionMessage.trim() || undefined,
        );
      setNextActionAssistantMessage(result.assistant_message);
      setNextActionProposal(result.proposal);
      if (result.proposal) {
        setNextActionTitle(result.proposal.title);
        setNextActionDescription(result.proposal.description);
        setNextActionRejectionReason('');
        setReplacementPending(false);
      } else if (replacementPending) {
        setError('La proposition refusée a été conservée, mais aucune nouvelle proposition n’est disponible. Réessayez.');
      }
    } catch (e) {
      try {
        const existingAction = await loadActiveProjectAction(client, projectId);
        if (existingAction) {
          setActiveAction(existingAction);
          setNextActionProposal(null);
          setNextActionAssistantMessage('');
          setReplacementPending(false);
          return;
        }
      } catch {
        // Keep the original request error when the active action cannot be reloaded.
      }
      const reason = e instanceof Error ? e.message : 'Impossible de proposer la prochaine action.';
      setError(replacementPending
        ? `La proposition refusée a été conservée. ${reason} Réessayez.`
        : reason);
    } finally {
      setNextActionSaving(false);
    }
  };

  const replaceNextAction = async () => {
    if (!currentStep || !nextActionProposal || activeAction || nextActionSaving) return;
    setNextActionSaving(true);
    setError('');
    const refusedProposal = editingNextAction
      ? {
        ...nextActionProposal,
        title: nextActionTitle,
        description: nextActionDescription,
      }
      : nextActionProposal;
    try {
      await refuseNextProjectAction(
        client,
        projectId,
        currentStep.id,
        refusedProposal,
        nextActionRejectionReason,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de conserver cette proposition refusée.');
      setNextActionSaving(false);
      return;
    }

    setNextActionProposal(null);
    setNextActionAssistantMessage('La proposition a été conservée comme refusée.');
    setNextActionMessage('');
    setNextActionRejectionReason('');
    setEditingNextAction(false);
    setReplacementPending(true);

    try {
      const result = await requestReplacementActionProposal(
        client,
        projectId,
        currentStep.id,
      );
      setNextActionAssistantMessage(result.assistant_message);
      setNextActionProposal(result.proposal);
      if (result.proposal) {
        setNextActionTitle(result.proposal.title);
        setNextActionDescription(result.proposal.description);
        setReplacementPending(false);
      } else {
        setError('La proposition refusée a été conservée, mais aucune nouvelle proposition n’est disponible. Réessayez.');
      }
    } catch (e) {
      try {
        const existingAction = await loadActiveProjectAction(client, projectId);
        if (existingAction) {
          setActiveAction(existingAction);
          setReplacementPending(false);
          return;
        }
      } catch {
        // Keep the replacement error if the active action cannot be reloaded.
      }
      const reason = e instanceof Error
        ? e.message
        : 'Impossible de proposer une action de remplacement.';
      setError(`La proposition refusée a été conservée. ${reason} Réessayez.`);
    } finally {
      setNextActionSaving(false);
    }
  };

  const confirmNextAction = async () => {
    if (!currentStep || !nextActionProposal || activeAction) return;
    setNextActionSaving(true);
    setError('');
    try {
      const savedAction = await confirmNextProjectAction(
        client,
        projectId,
        currentStep.id,
        editingNextAction
          ? {
            ...nextActionProposal,
            title: nextActionTitle,
            description: nextActionDescription,
          }
          : nextActionProposal,
      );
      setActiveAction(savedAction);
      setNextActionProposal(null);
      setNextActionAssistantMessage('');
      setNextActionMessage('');
      setNextActionRejectionReason('');
      setReplacementPending(false);
      setEditingNextAction(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer la prochaine action.');
    } finally {
      setNextActionSaving(false);
    }
  };

  const editNextAction = () => {
    if (!nextActionProposal) return;
    setNextActionTitle(nextActionProposal.title);
    setNextActionDescription(nextActionProposal.description);
    setEditingNextAction(true);
    setError('');
  };

  const cancelNextActionEdit = () => {
    if (!nextActionProposal) return;
    setNextActionTitle(nextActionProposal.title);
    setNextActionDescription(nextActionProposal.description);
    setEditingNextAction(false);
    setError('');
  };

  const startManualAction = () => {
    setManualActionTitle('');
    setManualActionDescription('');
    setManualActionCriteria('');
    setManualActionStepId('');
    setManualActionNewStep(false);
    setManualStepName('');
    setManualStepDescription('');
    setManualActionOpen(true);
    setError('');
  };

  const cancelManualAction = () => {
    setManualActionOpen(false);
    setManualActionNewStep(false);
    setManualActionStepId('');
    setError('');
  };

  const saveManualAction = async () => {
    if (!manualActionTitle.trim()) {
      setError('Le titre de l’action est requis.');
      return;
    }
    if (!manualActionCriteria.trim()) {
      setError('Les critères de fin sont requis pour une action manuelle.');
      return;
    }
    if (manualActionNewStep && !manualStepName.trim()) {
      setError('Le nom de la nouvelle étape est requis.');
      return;
    }
    if (!manualActionNewStep && !manualActionStepId) {
      setError('Choisissez une étape en cours ou à venir.');
      return;
    }

    setManualActionSaving(true);
    setError('');
    let createdStep = false;
    try {
      const currentAction = await loadActiveProjectAction(client, projectId);
      if (currentAction) {
        setActiveAction(currentAction);
        cancelManualAction();
        return;
      }

      const selectedStep = manualActionNewStep
        ? await saveProjectStep(client, {
          project_id: projectId,
          name: manualStepName,
          description: manualStepDescription,
          milestone_date: null,
          status: currentStep ? 'À venir' : 'En cours',
        })
        : steps.find(step => step.id === manualActionStepId);
      if (!selectedStep) {
        setError('Choisissez une étape en cours ou à venir de ce projet.');
        return;
      }
      createdStep = manualActionNewStep;
      const savedAction = await createManualProjectAction(
        client,
        projectId,
        selectedStep.id,
        {
          title: manualActionTitle,
          description: manualActionDescription,
          completion_criteria: manualActionCriteria,
        },
      );
      if (createdStep) await refresh();
      setActiveAction(savedAction);
      setManualActionOpen(false);
      setManualActionNewStep(false);
    } catch (e) {
      if (createdStep) await refresh();
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer l’action manuelle.');
    } finally {
      setManualActionSaving(false);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>Parcours du projet</Text>
      {progress !== null ? <Text>Progression : {Math.round(progress)} %</Text> : null}
      {!aiMode ? (
        <Pressable accessibilityRole="button" onPress={() => open()}>
          <Text>Ajouter une étape</Text>
        </Pressable>
      ) : null}
      {!aiMode && !steps.length && !loading ? (
        <Pressable accessibilityRole="button" onPress={startProposal}>
          <Text>Proposer un parcours initial avec l’IA</Text>
        </Pressable>
      ) : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel="Chargement du parcours" />
      ) : (
        <ScrollView accessibilityLabel="Parcours du projet">
          {steps.map((step, index) => (
            <View key={step.id} style={styles.step}>
              <Text style={styles.title}>{step.name} — {step.status}</Text>
              {step.description ? <Text>{step.description}</Text> : null}
              {step.milestone_date ? <Text>Jalon : {step.milestone_date}</Text> : null}
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Monter ${step.name}`} onPress={() => void move(index, -1)}><Text>Monter</Text></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Descendre ${step.name}`} onPress={() => void move(index, 1)}><Text>Descendre</Text></Pressable>
                <Pressable accessibilityRole="button" onPress={() => open(step)}><Text>Modifier</Text></Pressable>
                {step.status !== 'Terminée' ? (
                  <Pressable accessibilityRole="button" onPress={async () => {
                    try {
                      await completeProjectStep(client, step);
                      await refresh();
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Impossible de terminer cette étape.');
                    }
                  }}><Text>Terminer</Text></Pressable>
                ) : null}
              </View>
            </View>
          ))}
          {!steps.length && !aiMode ? <Text>Aucune étape pour le moment.</Text> : null}
        </ScrollView>
      )}
      {editing !== undefined ? (
        <View>
          <Text style={styles.heading}>{editing ? 'Modifier l’étape' : 'Nouvelle étape'}</Text>
          <TextInput accessibilityLabel="Nom de l’étape" placeholder="Nom de l’étape" value={name} onChangeText={setName} style={styles.input} />
          <TextInput accessibilityLabel="Description de l’étape (facultative)" placeholder="Description (facultative)" value={description} onChangeText={setDescription} style={styles.input} />
          <TextInput accessibilityLabel="Jalon (AAAA-MM-JJ, facultatif)" placeholder="Jalon (AAAA-MM-JJ, facultatif)" value={milestone} onChangeText={setMilestone} style={styles.input} />
          {statuses.map(value => <Pressable key={value} accessibilityRole="button" onPress={() => setStatus(value)}><Text>{status === value ? '✓ ' : ''}{value}</Text></Pressable>)}
          <Pressable accessibilityRole="button" onPress={() => void save()}><Text>Enregistrer l’étape</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => setEditing(undefined)}><Text>Annuler</Text></Pressable>
        </View>
      ) : null}
      {activeAction ? (
        <View>
          <Text style={styles.heading}>Action actuelle</Text>
          {steps.find(step => step.id === activeAction.step_id) ? (
            <Text>
              Étape associée : {steps.find(step => step.id === activeAction.step_id)?.name}
            </Text>
          ) : null}
          <Text style={styles.title}>{activeAction.title}</Text>
          {activeAction.description ? <Text>{activeAction.description}</Text> : null}
          <Text>{activeAction.completion_criteria}</Text>
          {activeAction.estimated_duration_minutes !== null ? (
            <Text>Durée estimée : {activeAction.estimated_duration_minutes} min</Text>
          ) : null}
        </View>
      ) : null}
      {!activeAction && actionsLoaded ? (
        <View>
          {currentStep ? (
            <>
              <Text style={styles.heading}>Prochaine action pour {currentStep.name}</Text>
              {nextActionAssistantMessage ? <Text>{nextActionAssistantMessage}</Text> : null}
              {nextActionProposal ? (
                <View style={styles.step}>
                  {editingNextAction ? (
                    <>
                      <TextInput
                        accessibilityLabel="Titre de la prochaine action"
                        onChangeText={setNextActionTitle}
                        placeholder="Titre"
                        style={styles.input}
                        value={nextActionTitle}
                      />
                      <TextInput
                        accessibilityLabel="Description de la prochaine action (facultative)"
                        multiline
                        onChangeText={setNextActionDescription}
                        placeholder="Description (facultative)"
                        style={[styles.input, styles.multiline]}
                        value={nextActionDescription}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={styles.title}>{nextActionProposal.title}</Text>
                      {nextActionProposal.description ? <Text>{nextActionProposal.description}</Text> : null}
                    </>
                  )}
                  <Text>{nextActionProposal.completion_criteria}</Text>
                  {nextActionProposal.estimated_duration_minutes !== undefined ? (
                    <Text>Durée estimée : {nextActionProposal.estimated_duration_minutes} min</Text>
                  ) : null}
                  {editingNextAction ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={nextActionSaving}
                      onPress={cancelNextActionEdit}
                    >
                      <Text>Annuler la modification</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      disabled={nextActionSaving}
                      onPress={editNextAction}
                    >
                      <Text>Modifier la proposition</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void confirmNextAction()}
                  >
                    <Text>{nextActionSaving ? 'Enregistrement…' : 'Confirmer la prochaine action'}</Text>
                  </Pressable>
                  <TextInput
                    accessibilityLabel="Raison du refus (facultative)"
                    maxLength={1_200}
                    onChangeText={setNextActionRejectionReason}
                    placeholder="Raison du refus (facultative)"
                    style={styles.input}
                    value={nextActionRejectionReason}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void replaceNextAction()}
                  >
                    <Text>{nextActionSaving ? 'Conservation…' : 'Remplacer cette proposition'}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <TextInput
                    accessibilityLabel="Précision facultative pour la prochaine action"
                    maxLength={4_000}
                    onChangeText={setNextActionMessage}
                    placeholder="Précision facultative"
                    style={styles.input}
                    value={nextActionMessage}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void requestNextAction()}
                  >
                    <Text>
                      {nextActionSaving
                        ? 'Préparation…'
                        : replacementPending
                        ? 'Réessayer le remplacement'
                        : 'Proposer la prochaine action'}
                    </Text>
                  </Pressable>
                </>
              )}
            </>
          ) : null}
          {!manualActionOpen ? (
            <Pressable
              accessibilityRole="button"
              disabled={manualActionSaving || nextActionSaving}
              onPress={startManualAction}
            >
              <Text>Créer une action manuellement</Text>
            </Pressable>
          ) : (
            <View style={styles.step}>
              <Text style={styles.heading}>Nouvelle action manuelle</Text>
              <TextInput
                accessibilityLabel="Titre de l’action manuelle"
                onChangeText={setManualActionTitle}
                placeholder="Titre de l’action"
                style={styles.input}
                value={manualActionTitle}
              />
              <TextInput
                accessibilityLabel="Description de l’action manuelle (facultative)"
                multiline
                onChangeText={setManualActionDescription}
                placeholder="Description (facultative)"
                style={[styles.input, styles.multiline]}
                value={manualActionDescription}
              />
              <TextInput
                accessibilityLabel="Critères de fin de l’action manuelle"
                multiline
                onChangeText={setManualActionCriteria}
                placeholder="Critères de fin (requis)"
                style={[styles.input, styles.multiline]}
                value={manualActionCriteria}
              />
              <Text>Rattacher à une étape du projet</Text>
              {steps.filter(step => step.status === 'En cours' || step.status === 'À venir').map(step => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: manualActionStepId === step.id }}
                  key={step.id}
                  onPress={() => {
                    setManualActionStepId(step.id);
                    setManualActionNewStep(false);
                  }}
                >
                  <Text>{manualActionStepId === step.id ? '✓ ' : ''}{step.name} — {step.status}</Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: manualActionNewStep }}
                onPress={() => {
                  setManualActionNewStep(true);
                  setManualActionStepId('');
                }}
              >
                <Text>{manualActionNewStep ? '✓ ' : ''}Créer une nouvelle étape</Text>
              </Pressable>
              {manualActionNewStep ? (
                <>
                  <TextInput
                    accessibilityLabel="Nom de la nouvelle étape"
                    onChangeText={setManualStepName}
                    placeholder="Nom de l’étape"
                    style={styles.input}
                    value={manualStepName}
                  />
                  <TextInput
                    accessibilityLabel="Description de la nouvelle étape (facultative)"
                    multiline
                    onChangeText={setManualStepDescription}
                    placeholder="Description de l’étape (facultative)"
                    style={[styles.input, styles.multiline]}
                    value={manualStepDescription}
                  />
                </>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={manualActionSaving || nextActionSaving}
                onPress={() => void saveManualAction()}
              >
                <Text>
                  {manualActionSaving
                    ? 'Enregistrement…'
                    : manualActionNewStep
                      ? 'Confirmer la nouvelle étape et créer l’action'
                      : 'Créer l’action manuelle'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={manualActionSaving}
                onPress={cancelManualAction}
              >
                <Text>Annuler</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
      {aiMode && proposal === null ? (
        <View>
          {assistantMessage ? <Text>{assistantMessage}</Text> : null}
          <TextInput
            accessibilityLabel="Consignes pour le parcours"
            multiline
            maxLength={4_000}
            onChangeText={setAiMessage}
            placeholder="Décrivez le résultat attendu ou les étapes à privilégier."
            style={[styles.input, styles.multiline]}
            value={aiMessage}
          />
          <Pressable
            accessibilityRole="button"
            disabled={aiSaving || !aiMessage.trim()}
            onPress={() => void requestProposal(aiMessage)}
          >
            <Text>{aiSaving ? 'Préparation…' : 'Demander une proposition'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={abandonProposal}>
            <Text>Continuer avec un parcours manuel</Text>
          </Pressable>
        </View>
      ) : null}
      {aiMode && proposal !== null ? (
        <View>
          <Text style={styles.heading}>Vérifiez la proposition avant de l’enregistrer</Text>
          <Text>{assistantMessage}</Text>
          {proposal.map((step, index) => (
            <View key={`proposal-${index}`} style={styles.step}>
              <Text style={styles.title}>Étape {index + 1}</Text>
              <TextInput
                accessibilityLabel={`Nom de l’étape proposée ${index + 1}`}
                editable={!persistenceStarted && !aiSaving}
                onChangeText={value => updateProposalStep(index, 'name', value)}
                placeholder="Nom de l’étape"
                style={styles.input}
                value={step.name}
              />
              <TextInput
                accessibilityLabel={`Description de l’étape proposée ${index + 1}`}
                editable={!persistenceStarted && !aiSaving}
                multiline
                onChangeText={value => updateProposalStep(index, 'description', value)}
                placeholder="Description (facultative)"
                style={[styles.input, styles.multiline]}
                value={step.description}
              />
              <TextInput
                accessibilityLabel={`Jalon de l’étape proposée ${index + 1}`}
                editable={!persistenceStarted && !aiSaving}
                onChangeText={value => updateProposalStep(index, 'milestone_date', value)}
                placeholder="Jalon (AAAA-MM-JJ, facultatif)"
                style={styles.input}
                value={step.milestone_date ?? ''}
              />
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            disabled={aiSaving || !proposal.length}
            onPress={approveProposal}
          >
            <Text>
              {aiSaving
                ? 'Enregistrement…'
                : persistenceStarted
                  ? 'Reprendre l’enregistrement du parcours'
                  : 'Approuver et enregistrer tout le parcours'}
            </Text>
          </Pressable>
          {persistenceStarted ? (
            <Text>
              Des étapes approuvées sont déjà enregistrées. Réessayez pour terminer le parcours.
            </Text>
          ) : null}
          <TextInput
            accessibilityLabel="Consignes de retravail du parcours"
            multiline
            maxLength={4_000}
            onChangeText={setReworkMessage}
            placeholder="Que souhaitez-vous modifier dans le parcours ?"
            style={[styles.input, styles.multiline]}
            editable={!persistenceStarted && !aiSaving}
            value={reworkMessage}
          />
          <Pressable
            accessibilityRole="button"
            disabled={aiSaving || persistenceStarted || !reworkMessage.trim()}
            onPress={() => void requestProposal(reworkMessage, [
              ...aiHistory,
              proposalHistory(proposal),
            ])}
          >
            <Text>{aiSaving ? 'Retravail…' : 'Retravailler toute la proposition'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={aiSaving || persistenceStarted}
            onPress={abandonProposal}
          >
            <Text>Refuser la proposition</Text>
          </Pressable>
        </View>
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderColor: '#ddd' },
  heading: { fontSize: 18, fontWeight: '600', marginVertical: 8 },
  title: { fontWeight: '600' },
  step: { paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingVertical: 8 },
  input: { minHeight: 44, borderWidth: 1, borderColor: '#777', borderRadius: 6, paddingHorizontal: 10, marginVertical: 6 },
  multiline: { minHeight: 88, paddingVertical: 10, textAlignVertical: 'top' },
});
