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
  requestDecomposeActionProposal,
  requestReplacementActionProposal,
  requestNextActionProposal,
  type NextActionProposal,
} from '../lib/project-actions-ai';
import {
  completeProjectActionAt80,
  createManualProjectAction,
  confirmNextProjectAction,
  loadActiveProjectAction,
  refuseNextProjectAction,
  type ProjectAction,
} from '../lib/project-actions';
import { loadProjectIdeas, type ProjectIdea } from '../lib/project-ideas';
import { loadCombinedProjectProgress } from '../lib/project-progress';
import { isProjectLongInterruptionEligible } from '../lib/project-roadmap-extensions';
import type { Project } from '../lib/projects';
import IdeaReviewPanel from './IdeaReviewPanel';
import ProjectClosurePanel from './ProjectClosurePanel';
import ProjectDeadlinesAndRevisionPanel from './ProjectDeadlinesAndRevisionPanel';
import ProjectHistoryPanel from './ProjectHistoryPanel';
import ProjectReprisePanel from './ProjectReprisePanel';
import WorkSessionScreen from './WorkSessionScreen';

interface Props {
  client: Pick<SupabaseClient, 'from' | 'rpc' | 'functions'>;
  projectId: string;
  project?: Project;
  projectTitle?: string;
  projectDescription?: string;
  onSwitchProject?: () => void;
  onProjectUpdated?: () => void | Promise<void>;
}

type DecompositionLevel = {
  assistantMessage: string;
  actions: NextActionProposal[];
};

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
  project,
  projectTitle = '',
  projectDescription = '',
  onSwitchProject,
  onProjectUpdated,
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
  const [decompositionLevels, setDecompositionLevels] =
    useState<DecompositionLevel[]>([]);
  const [selectedDecomposedIndex, setSelectedDecomposedIndex] = useState(0);
  const [editingDecomposedAction, setEditingDecomposedAction] = useState(false);
  const [decomposedActionTitle, setDecomposedActionTitle] = useState('');
  const [decomposedActionDescription, setDecomposedActionDescription] =
    useState('');
  const [decomposeMessage, setDecomposeMessage] = useState('');
  const [sessionOpen, setSessionOpen] = useState(false);
  const [actionCompleting, setActionCompleting] = useState(false);
  const [ideas, setIdeas] = useState<ProjectIdea[]>([]);
  const [ideaReviewOpen, setIdeaReviewOpen] = useState(false);
  const [ideaReviewTab, setIdeaReviewTab] = useState<'pending' | 'archived'>('pending');
  const [proactiveReexamineIdea, setProactiveReexamineIdea] =
    useState<ProjectIdea | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [closureOpen, setClosureOpen] = useState(false);
  const [repriseDismissed, setRepriseDismissed] = useState(false);

  const refreshIdeas = useCallback(async (): Promise<ProjectIdea[]> => {
    if (typeof loadProjectIdeas !== 'function') return [];
    try {
      const nextIdeas = await loadProjectIdeas(client, projectId);
      setIdeas(nextIdeas);
      return nextIdeas;
    } catch {
      return [];
    }
  }, [client, projectId]);

  const refresh = useCallback(async (): Promise<ProjectStep[] | null> => {
    try {
      const [nextSteps, currentAction, nextIdeas] = await Promise.all([
        loadProjectSteps(client, projectId),
        loadActiveProjectAction(client, projectId),
        typeof loadProjectIdeas === 'function'
          ? loadProjectIdeas(client, projectId).catch(() => [] as ProjectIdea[])
          : Promise.resolve([] as ProjectIdea[]),
      ]);
      setSteps(nextSteps);
      setActiveAction(currentAction);
      setIdeas(nextIdeas);
      setActionsLoaded(true);
      try {
        if (typeof loadCombinedProjectProgress === 'function') {
          setProgress(await loadCombinedProjectProgress(client, projectId));
        } else {
          setProgress(await loadProjectProgress(client, projectId));
        }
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
    setDecompositionLevels([]);
    setSelectedDecomposedIndex(0);
    setEditingDecomposedAction(false);
    setDecomposedActionTitle('');
    setDecomposedActionDescription('');
    setDecomposeMessage('');
    setManualActionOpen(false);
    setSessionOpen(false);
    setActionCompleting(false);
    setIdeaReviewOpen(false);
    setProactiveReexamineIdea(null);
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
  const currentDecomposition = decompositionLevels.length > 0
    ? decompositionLevels[decompositionLevels.length - 1]
    : null;
  const selectedDecomposedAction = currentDecomposition
    ? currentDecomposition.actions[selectedDecomposedIndex] ?? null
    : null;

  const clearPendingActionProposals = () => {
    setNextActionProposal(null);
    setNextActionAssistantMessage('');
    setNextActionMessage('');
    setNextActionRejectionReason('');
    setReplacementPending(false);
    setEditingNextAction(false);
    setDecompositionLevels([]);
    setSelectedDecomposedIndex(0);
    setEditingDecomposedAction(false);
    setDecomposedActionTitle('');
    setDecomposedActionDescription('');
    setDecomposeMessage('');
  };

  const reloadActiveActionOnConflict = async (): Promise<boolean> => {
    try {
      const existingAction = await loadActiveProjectAction(client, projectId);
      if (!existingAction) return false;
      setActiveAction(existingAction);
      clearPendingActionProposals();
      return true;
    } catch {
      return false;
    }
  };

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
      if (await reloadActiveActionOnConflict()) return;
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
      if (await reloadActiveActionOnConflict()) return;
      const reason = e instanceof Error
        ? e.message
        : 'Impossible de proposer une action de remplacement.';
      setError(`La proposition refusée a été conservée. ${reason} Réessayez.`);
    } finally {
      setNextActionSaving(false);
    }
  };

  const confirmProposal = async (proposalToConfirm: NextActionProposal) => {
    if (!currentStep || activeAction || nextActionSaving) return;
    setNextActionSaving(true);
    setError('');
    try {
      const savedAction = await confirmNextProjectAction(
        client,
        projectId,
        currentStep.id,
        proposalToConfirm,
      );
      setActiveAction(savedAction);
      clearPendingActionProposals();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer la prochaine action.');
    } finally {
      setNextActionSaving(false);
    }
  };

  const confirmNextAction = async () => {
    if (!nextActionProposal) return;
    await confirmProposal(
      editingNextAction
        ? {
          ...nextActionProposal,
          title: nextActionTitle,
          description: nextActionDescription,
        }
        : nextActionProposal,
    );
  };

  const decomposeCurrentAction = async () => {
    if (!currentStep || activeAction || nextActionSaving) return;
    const sourceProposal = currentDecomposition
      ? (selectedDecomposedAction
        ? (editingDecomposedAction
          ? {
            ...selectedDecomposedAction,
            title: decomposedActionTitle,
            description: decomposedActionDescription,
          }
          : selectedDecomposedAction)
        : null)
      : (nextActionProposal
        ? (editingNextAction
          ? {
            ...nextActionProposal,
            title: nextActionTitle,
            description: nextActionDescription,
          }
          : nextActionProposal)
        : null);
    if (!sourceProposal) return;

    setNextActionSaving(true);
    setError('');
    try {
      const trimmedMessage = decomposeMessage.trim();
      const result = await requestDecomposeActionProposal(
        client,
        projectId,
        currentStep.id,
        sourceProposal,
        trimmedMessage ? trimmedMessage : undefined,
      );
      if (!result.proposal) {
        setError(
          result.assistant_message
            ? `Aucune décomposition disponible. ${result.assistant_message}`
            : 'Aucune décomposition disponible. Vous pouvez réessayer ou poursuivre avec la proposition affichée.',
        );
        return;
      }
      const nextActions = result.proposal.actions;
      setDecompositionLevels(previous => [
        ...previous,
        {
          assistantMessage: result.assistant_message,
          actions: nextActions,
        },
      ]);
      setSelectedDecomposedIndex(0);
      setEditingDecomposedAction(false);
      setDecomposedActionTitle(nextActions[0].title);
      setDecomposedActionDescription(nextActions[0].description);
      setDecomposeMessage('');
    } catch (e) {
      if (await reloadActiveActionOnConflict()) return;
      setError(
        e instanceof Error
          ? e.message
          : 'Impossible de décomposer cette action.',
      );
    } finally {
      setNextActionSaving(false);
    }
  };

  const selectDecomposedAction = (index: number) => {
    if (!currentDecomposition) return;
    const action = currentDecomposition.actions[index];
    if (!action) return;
    setSelectedDecomposedIndex(index);
    setEditingDecomposedAction(false);
    setDecomposedActionTitle(action.title);
    setDecomposedActionDescription(action.description);
    setError('');
  };

  const editDecomposedAction = () => {
    if (!selectedDecomposedAction) return;
    setDecomposedActionTitle(selectedDecomposedAction.title);
    setDecomposedActionDescription(selectedDecomposedAction.description);
    setEditingDecomposedAction(true);
    setError('');
  };

  const cancelDecomposedActionEdit = () => {
    if (!selectedDecomposedAction) return;
    setDecomposedActionTitle(selectedDecomposedAction.title);
    setDecomposedActionDescription(selectedDecomposedAction.description);
    setEditingDecomposedAction(false);
    setError('');
  };

  const confirmDecomposedAction = async () => {
    if (!selectedDecomposedAction) return;
    await confirmProposal(
      editingDecomposedAction
        ? {
          ...selectedDecomposedAction,
          title: decomposedActionTitle,
          description: decomposedActionDescription,
        }
        : selectedDecomposedAction,
    );
  };

  const cancelDecomposition = () => {
    setDecompositionLevels(previous => {
      const next = previous.slice(0, -1);
      const restored = next[next.length - 1]?.actions[0];
      setSelectedDecomposedIndex(0);
      setEditingDecomposedAction(false);
      setDecomposedActionTitle(restored?.title ?? '');
      setDecomposedActionDescription(restored?.description ?? '');
      setDecomposeMessage('');
      setError('');
      return next;
    });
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
        clearPendingActionProposals();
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
      clearPendingActionProposals();
      setManualActionOpen(false);
      setManualActionNewStep(false);
    } catch (e) {
      if (createdStep) await refresh();
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer l’action manuelle.');
    } finally {
      setManualActionSaving(false);
    }
  };

  const handleActionCompletedAt80 = async () => {
    setSessionOpen(false);
    setActiveAction(null);
    clearPendingActionProposals();
    await refresh();
    const latestIdeas = await refreshIdeas();
    const sidelined = latestIdeas.find(idea => idea.status === 'Mise de côté');
    if (sidelined) {
      setProactiveReexamineIdea(sidelined);
    }
  };

  const completeActiveActionDirectly = async () => {
    if (!activeAction || actionCompleting) return;
    setActionCompleting(true);
    setError('');
    try {
      await completeProjectActionAt80(client, projectId, activeAction.id);
      await handleActionCompletedAt80();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de valider cette action à 80 %.');
    } finally {
      setActionCompleting(false);
    }
  };

  const allStepsCompleted =
    steps.length > 0 && steps.every(step => step.status === 'Terminée');
  const pendingIdeas = ideas.filter(idea => idea.status === 'En attente');
  const archivedIdeas = ideas.filter(idea => idea.status === 'Mise de côté');

  if (sessionOpen && activeAction) {
    return (
      <WorkSessionScreen
        action={activeAction}
        client={client}
        onActionCompleted={handleActionCompletedAt80}
        onActionUpdated={updatedAction => setActiveAction(updatedAction)}
        onExit={async () => {
          setSessionOpen(false);
          await refreshIdeas();
        }}
        onSwitchProject={
          onSwitchProject
            ? () => {
                setSessionOpen(false);
                onSwitchProject();
              }
            : undefined
        }
        projectId={projectId}
        projectTitle={projectTitle}
        stepId={activeAction.step_id}
      />
    );
  }

  const showReprise =
    Boolean(project) &&
    !repriseDismissed &&
    typeof isProjectLongInterruptionEligible === 'function' &&
    isProjectLongInterruptionEligible(project as Project);

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>Parcours du projet</Text>
      {progress !== null ? <Text>Progression : {Math.round(progress)} %</Text> : null}
      {showReprise && project ? (
        <ProjectReprisePanel
          activeAction={activeAction}
          client={client}
          onAdoptedAction={async () => {
            setRepriseDismissed(true);
            await refresh();
          }}
          onDismiss={() => setRepriseDismissed(true)}
          progress={progress}
          project={project}
          steps={steps}
        />
      ) : null}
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
              <Text style={styles.title}>
                {step.status === 'Terminée' ? '[✓] ' : step.status === 'En cours' ? '[→] ' : '[○] '}
                {step.name} — {step.status}
              </Text>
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
          <Pressable
            accessibilityRole="button"
            disabled={actionCompleting}
            onPress={() => {
              setIdeaReviewOpen(false);
              setSessionOpen(true);
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Démarrer une session de travail</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={actionCompleting}
            onPress={() => void completeActiveActionDirectly()}
            style={styles.secondaryButton}
          >
            <Text>
              {actionCompleting ? 'Validation…' : 'Fait à 80 % — C’est suffisant !'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {!activeAction && actionsLoaded ? (
        <View>
          {allStepsCompleted ? (
            <View style={styles.step}>
              <Text style={styles.heading}>Parcours d’étapes achevé</Text>
              <Text>
                Toutes les étapes de ce parcours sont terminées. Vous pourrez réaliser le bilan final avant de clôturer ce projet.
              </Text>
              {project && project.status === 'Actif' && !closureOpen ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setClosureOpen(true)}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>
                    Faire le bilan final et clôturer
                  </Text>
                </Pressable>
              ) : null}
              {project && closureOpen ? (
                <ProjectClosurePanel
                  client={client}
                  onAdjusted={async () => {
                    setClosureOpen(false);
                    await refresh();
                  }}
                  onClosed={async () => {
                    setClosureOpen(false);
                    if (onProjectUpdated) await onProjectUpdated();
                  }}
                  onKeepActive={() => setClosureOpen(false)}
                  project={project}
                  steps={steps}
                />
              ) : null}
            </View>
          ) : currentStep ? (
            <>
              <Text style={styles.heading}>Prochaine action pour {currentStep.name}</Text>
              {!nextActionProposal && !currentDecomposition && !manualActionOpen ? (
                <Text>
                  Aucune action en cours pour le moment sur cette étape. Vous pouvez demander une proposition à l’IA, créer une action manuellement sans IA, ou rester sur cette étape.
                </Text>
              ) : null}
              {currentDecomposition ? (
                <View>
                  {currentDecomposition.assistantMessage ? (
                    <Text>{currentDecomposition.assistantMessage}</Text>
                  ) : null}
                  <Text>Actions plus petites proposées pour {currentStep.name}</Text>
                  {currentDecomposition.actions.map((item, index) => {
                    const isSelected = selectedDecomposedIndex === index;
                    return (
                      <View key={`decomposed-${index}`} style={styles.step}>
                        <Pressable
                          accessibilityLabel={`Choisir l’action proposée ${index + 1} : ${item.title}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          disabled={nextActionSaving}
                          onPress={() => selectDecomposedAction(index)}
                        >
                          <Text style={styles.title}>
                            {isSelected ? '✓ ' : ''}{item.title}
                          </Text>
                        </Pressable>
                        {isSelected && editingDecomposedAction ? (
                          <>
                            <TextInput
                              accessibilityLabel="Titre de l’action proposée"
                              onChangeText={setDecomposedActionTitle}
                              placeholder="Titre"
                              style={styles.input}
                              value={decomposedActionTitle}
                            />
                            <TextInput
                              accessibilityLabel="Description de l’action proposée (facultative)"
                              multiline
                              onChangeText={setDecomposedActionDescription}
                              placeholder="Description (facultative)"
                              style={[styles.input, styles.multiline]}
                              value={decomposedActionDescription}
                            />
                          </>
                        ) : item.description ? (
                          <Text>{item.description}</Text>
                        ) : null}
                        <Text>{item.completion_criteria}</Text>
                        {item.estimated_duration_minutes !== undefined ? (
                          <Text>Durée estimée : {item.estimated_duration_minutes} min</Text>
                        ) : null}
                        {isSelected ? (
                          <>
                            {editingDecomposedAction ? (
                              <Pressable
                                accessibilityRole="button"
                                disabled={nextActionSaving}
                                onPress={cancelDecomposedActionEdit}
                              >
                                <Text>Annuler la modification</Text>
                              </Pressable>
                            ) : (
                              <Pressable
                                accessibilityRole="button"
                                disabled={nextActionSaving}
                                onPress={editDecomposedAction}
                              >
                                <Text>Modifier la proposition</Text>
                              </Pressable>
                            )}
                            <Pressable
                              accessibilityRole="button"
                              disabled={nextActionSaving}
                              onPress={() => void confirmDecomposedAction()}
                            >
                              <Text>{nextActionSaving ? 'Enregistrement…' : 'Confirmer la prochaine action'}</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              disabled={nextActionSaving}
                              onPress={() => void decomposeCurrentAction()}
                            >
                              <Text>{nextActionSaving ? 'Décomposition…' : 'Décomposer davantage'}</Text>
                            </Pressable>
                          </>
                        ) : null}
                      </View>
                    );
                  })}
                  <TextInput
                    accessibilityLabel="Précision facultative pour décomposer"
                    maxLength={4_000}
                    onChangeText={setDecomposeMessage}
                    placeholder="Précision facultative pour décomposer"
                    style={styles.input}
                    value={decomposeMessage}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={cancelDecomposition}
                  >
                    <Text>Annuler la décomposition</Text>
                  </Pressable>
                </View>
              ) : nextActionProposal ? (
                <View style={styles.step}>
                  {nextActionAssistantMessage ? <Text>{nextActionAssistantMessage}</Text> : null}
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
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void decomposeCurrentAction()}
                  >
                    <Text>{nextActionSaving ? 'Décomposition…' : 'Décomposer davantage'}</Text>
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
                  {nextActionAssistantMessage ? <Text>{nextActionAssistantMessage}</Text> : null}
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
      {proactiveReexamineIdea && !ideaReviewOpen ? (
        <View style={styles.step}>
          <Text>
            Suggestion : souhaitez-vous réexaminer l’idée mise de côté « {proactiveReexamineIdea.content} » ?
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setIdeaReviewTab('archived');
              setIdeaReviewOpen(true);
            }}
            style={styles.secondaryButton}
          >
            <Text>Réexaminer cette idée</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setProactiveReexamineIdea(null)}
            style={styles.secondaryButton}
          >
            <Text>Plus tard</Text>
          </Pressable>
        </View>
      ) : null}
      {!ideaReviewOpen && (pendingIdeas.length > 0 || archivedIdeas.length > 0) ? (
        <View style={styles.actions}>
          {pendingIdeas.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setIdeaReviewTab('pending');
                setProactiveReexamineIdea(null);
                setIdeaReviewOpen(true);
              }}
              style={styles.secondaryButton}
            >
              <Text>Examiner les idées en attente ({pendingIdeas.length})</Text>
            </Pressable>
          ) : null}
          {archivedIdeas.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setIdeaReviewTab('archived');
                setProactiveReexamineIdea(null);
                setIdeaReviewOpen(true);
              }}
              style={styles.secondaryButton}
            >
              <Text>Idées mises de côté ({archivedIdeas.length})</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {ideaReviewOpen ? (
        <IdeaReviewPanel
          client={client}
          initialTab={ideaReviewTab}
          onClose={() => {
            setIdeaReviewOpen(false);
            setProactiveReexamineIdea(null);
          }}
          onIdeasChanged={async () => {
            await refreshIdeas();
            setProactiveReexamineIdea(null);
          }}
          onStepsChanged={async () => {
            await refresh();
          }}
          proactiveCandidate={proactiveReexamineIdea}
          projectId={projectId}
          steps={steps}
        />
      ) : null}
      {project && project.status === 'Actif' && steps.length > 0 ? (
        <ProjectDeadlinesAndRevisionPanel
          client={client}
          onUpdated={async () => {
            await refresh();
            if (onProjectUpdated) await onProjectUpdated();
          }}
          project={project}
          steps={steps}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => setHistoryOpen(current => !current)}
        style={styles.secondaryButton}
      >
        <Text>
          {historyOpen ? 'Masquer l’historique du projet' : 'Voir l’historique du projet'}
        </Text>
      </Pressable>
      {historyOpen ? (
        <ProjectHistoryPanel client={client} projectId={projectId} />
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
  primaryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#1f4d3a', borderRadius: 6, marginTop: 8 },
  primaryButtonText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
  secondaryButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: '#1f4d3a', borderRadius: 6, marginTop: 6 },
});
