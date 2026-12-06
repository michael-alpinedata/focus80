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

  const QUICK_NEXT_ACTION_PROMPTS = [
    'Action courte (5–10 min)',
    'Facile pour démarrer',
    'Concret à 80 %',
  ];

  const QUICK_ROADMAP_PROMPTS = [
    'Parcours simple en 4 étapes',
    'Version légère à 80 %',
  ];

  const requestNextAction = async (overrideMessage?: string) => {
    if (!currentStep || activeAction || nextActionProposal) return;
    setNextActionSaving(true);
    setError('');
    const promptMessage =
      typeof overrideMessage === 'string'
        ? overrideMessage.trim()
        : nextActionMessage.trim();
    try {
      const result = replacementPending
        ? await requestReplacementActionProposal(client, projectId, currentStep.id)
        : await requestNextActionProposal(
          client,
          projectId,
          currentStep.id,
          promptMessage || undefined,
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

  const roundedProgress = progress !== null ? Math.max(0, Math.min(100, Math.round(progress))) : null;

  return (
    <View style={styles.box}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Parcours du projet</Text>
        {roundedProgress !== null ? (
          <Text style={styles.progressBadge}>Progression : {roundedProgress} %</Text>
        ) : null}
      </View>
      {roundedProgress !== null ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${roundedProgress}%` }]} />
        </View>
      ) : null}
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

      {activeAction ? (
        <View style={styles.priorityCard}>
          <Text style={styles.heading}>Action actuelle</Text>
          {steps.find(step => step.id === activeAction.step_id) ? (
            <Text style={styles.stepContextBadge}>
              Étape associée : {steps.find(step => step.id === activeAction.step_id)?.name}
            </Text>
          ) : null}
          <Text style={styles.actionTitle}>{activeAction.title}</Text>
          {activeAction.description ? (
            <Text style={styles.body}>{activeAction.description}</Text>
          ) : null}
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Critères à 80 % (DoD)</Text>
            <Text style={styles.infoText}>{activeAction.completion_criteria}</Text>
          </View>
          {activeAction.estimated_duration_minutes !== null ? (
            <Text style={styles.metaText}>
              Durée estimée : {activeAction.estimated_duration_minutes} min
            </Text>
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
            <Text style={styles.secondaryButtonText}>
              {actionCompleting ? 'Validation…' : 'Fait à 80 % — C’est suffisant !'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {!activeAction && actionsLoaded ? (
        <View style={styles.priorityCard}>
          {allStepsCompleted ? (
            <View>
              <Text style={styles.heading}>Parcours d’étapes achevé</Text>
              <Text style={styles.body}>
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
                <Text style={styles.body}>
                  Aucune action en cours pour le moment sur cette étape. Lancez une proposition IA en 1 clic ou créez une action manuellement.
                </Text>
              ) : null}
              {currentDecomposition ? (
                <View>
                  {currentDecomposition.assistantMessage ? (
                    <View style={styles.infoBox}>
                      <Text style={styles.infoText}>{currentDecomposition.assistantMessage}</Text>
                    </View>
                  ) : null}
                  <Text style={styles.subheading}>Actions plus petites proposées pour {currentStep.name}</Text>
                  {currentDecomposition.actions.map((item, index) => {
                    const isSelected = selectedDecomposedIndex === index;
                    return (
                      <View
                        key={`decomposed-${index}`}
                        style={[styles.choiceCard, isSelected && styles.choiceCardSelected]}
                      >
                        <Pressable
                          accessibilityLabel={`Choisir l’action proposée ${index + 1} : ${item.title}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          disabled={nextActionSaving}
                          onPress={() => selectDecomposedAction(index)}
                          style={styles.choiceTrigger}
                        >
                          <Text style={[styles.choiceTitle, isSelected && styles.choiceTitleSelected]}>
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
                          <Text style={styles.body}>{item.description}</Text>
                        ) : null}
                        <View style={styles.infoBox}>
                          <Text style={styles.infoText}>{item.completion_criteria}</Text>
                        </View>
                        {item.estimated_duration_minutes !== undefined ? (
                          <Text style={styles.metaText}>
                            Durée estimée : {item.estimated_duration_minutes} min
                          </Text>
                        ) : null}
                        {isSelected ? (
                          <View style={styles.buttonStack}>
                            {editingDecomposedAction ? (
                              <Pressable
                                accessibilityRole="button"
                                disabled={nextActionSaving}
                                onPress={cancelDecomposedActionEdit}
                                style={styles.secondaryButton}
                              >
                                <Text style={styles.secondaryButtonText}>Annuler la modification</Text>
                              </Pressable>
                            ) : (
                              <Pressable
                                accessibilityRole="button"
                                disabled={nextActionSaving}
                                onPress={editDecomposedAction}
                                style={styles.secondaryButton}
                              >
                                <Text style={styles.secondaryButtonText}>Modifier la proposition</Text>
                              </Pressable>
                            )}
                            <Pressable
                              accessibilityRole="button"
                              disabled={nextActionSaving}
                              onPress={() => void confirmDecomposedAction()}
                              style={styles.primaryButton}
                            >
                              <Text style={styles.primaryButtonText}>
                                {nextActionSaving ? 'Enregistrement…' : 'Confirmer la prochaine action'}
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              disabled={nextActionSaving}
                              onPress={() => void decomposeCurrentAction()}
                              style={styles.secondaryButton}
                            >
                              <Text style={styles.secondaryButtonText}>
                                {nextActionSaving ? 'Décomposition…' : 'Décomposer davantage'}
                              </Text>
                            </Pressable>
                          </View>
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
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Annuler la décomposition</Text>
                  </Pressable>
                </View>
              ) : nextActionProposal ? (
                <View style={styles.innerCard}>
                  {nextActionAssistantMessage ? (
                    <View style={styles.infoBox}>
                      <Text style={styles.infoText}>{nextActionAssistantMessage}</Text>
                    </View>
                  ) : null}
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
                      <Text style={styles.actionTitle}>{nextActionProposal.title}</Text>
                      {nextActionProposal.description ? (
                        <Text style={styles.body}>{nextActionProposal.description}</Text>
                      ) : null}
                    </>
                  )}
                  <View style={styles.infoBox}>
                    <Text style={styles.infoLabel}>Critères à 80 % (DoD)</Text>
                    <Text style={styles.infoText}>{nextActionProposal.completion_criteria}</Text>
                  </View>
                  {nextActionProposal.estimated_duration_minutes !== undefined ? (
                    <Text style={styles.metaText}>
                      Durée estimée : {nextActionProposal.estimated_duration_minutes} min
                    </Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void confirmNextAction()}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>
                      {nextActionSaving ? 'Enregistrement…' : 'Confirmer la prochaine action'}
                    </Text>
                  </Pressable>
                  <View style={styles.actions}>
                    {editingNextAction ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={nextActionSaving}
                        onPress={cancelNextActionEdit}
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.secondaryButtonText}>Annuler la modification</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        disabled={nextActionSaving}
                        onPress={editNextAction}
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.secondaryButtonText}>Modifier la proposition</Text>
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      disabled={nextActionSaving}
                      onPress={() => void decomposeCurrentAction()}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>
                        {nextActionSaving ? 'Décomposition…' : 'Décomposer davantage'}
                      </Text>
                    </Pressable>
                  </View>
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
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {nextActionSaving ? 'Conservation…' : 'Remplacer cette proposition'}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.buttonStack}>
                  {nextActionAssistantMessage ? (
                    <View style={styles.infoBox}>
                      <Text style={styles.infoText}>{nextActionAssistantMessage}</Text>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={nextActionSaving}
                    onPress={() => void requestNextAction()}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>
                      {nextActionSaving
                        ? 'Préparation…'
                        : replacementPending
                        ? 'Réessayer le remplacement'
                        : 'Proposer la prochaine action'}
                    </Text>
                  </Pressable>
                  {!replacementPending ? (
                    <View style={styles.chipRow}>
                      {QUICK_NEXT_ACTION_PROMPTS.map(chip => (
                        <Pressable
                          key={chip}
                          accessibilityRole="button"
                          disabled={nextActionSaving}
                          onPress={() => void requestNextAction(chip)}
                          style={styles.quickChip}
                        >
                          <Text style={styles.quickChipText}>{chip}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <TextInput
                    accessibilityLabel="Précision facultative pour la prochaine action"
                    maxLength={4_000}
                    onChangeText={setNextActionMessage}
                    placeholder="Précision facultative (optionnel)"
                    style={styles.input}
                    value={nextActionMessage}
                  />
                </View>
              )}
            </>
          ) : null}
          {!manualActionOpen ? (
            <Pressable
              accessibilityRole="button"
              disabled={manualActionSaving || nextActionSaving}
              onPress={startManualAction}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Créer une action manuellement</Text>
            </Pressable>
          ) : (
            <View style={styles.innerCard}>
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
              <Text style={styles.subheading}>Rattacher à une étape du projet</Text>
              <View style={styles.choiceList}>
                {steps.filter(step => step.status === 'En cours' || step.status === 'À venir').map(step => {
                  const selectedStep = manualActionStepId === step.id;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedStep }}
                      key={step.id}
                      onPress={() => {
                        setManualActionStepId(step.id);
                        setManualActionNewStep(false);
                      }}
                      style={[styles.choiceCard, selectedStep && styles.choiceCardSelected]}
                    >
                      <Text style={[styles.choiceTitle, selectedStep && styles.choiceTitleSelected]}>
                        {selectedStep ? '✓ ' : ''}{step.name} — {step.status}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: manualActionNewStep }}
                  onPress={() => {
                    setManualActionNewStep(true);
                    setManualActionStepId('');
                  }}
                  style={[styles.choiceCard, manualActionNewStep && styles.choiceCardSelected]}
                >
                  <Text style={[styles.choiceTitle, manualActionNewStep && styles.choiceTitleSelected]}>
                    {manualActionNewStep ? '✓ ' : ''}Créer une nouvelle étape
                  </Text>
                </Pressable>
              </View>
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
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>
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
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Annuler</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      {aiMode && proposal === null ? (
        <View style={styles.innerCard}>
          {assistantMessage ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{assistantMessage}</Text>
            </View>
          ) : null}
          <View style={styles.chipRow}>
            {QUICK_ROADMAP_PROMPTS.map(chip => (
              <Pressable
                key={chip}
                accessibilityRole="button"
                disabled={aiSaving}
                onPress={() =>
                  void requestProposal(
                    `${initialProposalMessage(projectTitle, projectDescription)} Privilégie : ${chip}.`.slice(0, 4_000),
                  )
                }
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>{chip}</Text>
              </Pressable>
            ))}
          </View>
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
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {aiSaving ? 'Préparation…' : 'Demander une proposition'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={abandonProposal}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Continuer avec un parcours manuel</Text>
          </Pressable>
        </View>
      ) : null}

      {aiMode && proposal !== null ? (
        <View style={styles.innerCard}>
          <Text style={styles.heading}>Vérifiez la proposition avant de l’enregistrer</Text>
          {assistantMessage ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{assistantMessage}</Text>
            </View>
          ) : null}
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
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {aiSaving
                ? 'Enregistrement…'
                : persistenceStarted
                  ? 'Reprendre l’enregistrement du parcours'
                  : 'Approuver et enregistrer tout le parcours'}
            </Text>
          </Pressable>
          {persistenceStarted ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                Des étapes approuvées sont déjà enregistrées. Réessayez pour terminer le parcours.
              </Text>
            </View>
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
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={aiSaving || persistenceStarted || !reworkMessage.trim()}
              onPress={() => void requestProposal(reworkMessage, [
                ...aiHistory,
                proposalHistory(proposal),
              ])}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>
                {aiSaving ? 'Retravail…' : 'Retravailler toute la proposition'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={aiSaving || persistenceStarted}
              onPress={abandonProposal}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Refuser la proposition</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.stepsSection}>
        <View style={styles.actions}>
          {!aiMode ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => open()}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Ajouter une étape</Text>
            </Pressable>
          ) : null}
          {!aiMode && !steps.length && !loading ? (
            <Pressable
              accessibilityRole="button"
              onPress={startProposal}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Proposer un parcours initial avec l’IA</Text>
            </Pressable>
          ) : null}
        </View>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Chargement du parcours" />
        ) : (
          <ScrollView accessibilityLabel="Parcours du projet">
            {steps.map((step, index) => (
              <View key={step.id} style={styles.step}>
                <View style={styles.stepHeaderRow}>
                  <Text style={styles.title}>
                    {step.status === 'Terminée' ? '[✓] ' : step.status === 'En cours' ? '[→] ' : '[○] '}
                    {step.name} — {step.status}
                  </Text>
                  <Text
                    style={[
                      styles.statusBadge,
                      step.status === 'Terminée'
                        ? styles.statusBadgeDone
                        : step.status === 'En cours'
                        ? styles.statusBadgeCurrent
                        : styles.statusBadgeUpcoming,
                    ]}
                  >
                    {step.status}
                  </Text>
                </View>
                {step.description ? <Text style={styles.body}>{step.description}</Text> : null}
                {step.milestone_date ? (
                  <Text style={styles.metaText}>Jalon : {step.milestone_date}</Text>
                ) : null}
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Monter ${step.name}`}
                    onPress={() => void move(index, -1)}
                    style={styles.pillButton}
                  >
                    <Text style={styles.pillButtonText}>Monter</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Descendre ${step.name}`}
                    onPress={() => void move(index, 1)}
                    style={styles.pillButton}
                  >
                    <Text style={styles.pillButtonText}>Descendre</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => open(step)}
                    style={styles.pillButton}
                  >
                    <Text style={styles.pillButtonText}>Modifier</Text>
                  </Pressable>
                  {step.status !== 'Terminée' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await completeProjectStep(client, step);
                          await refresh();
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'Impossible de terminer cette étape.');
                        }
                      }}
                      style={styles.pillButtonAccent}
                    >
                      <Text style={styles.pillButtonAccentText}>Terminer</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))}
            {!steps.length && !aiMode ? (
              <Text style={styles.body}>Aucune étape pour le moment.</Text>
            ) : null}
          </ScrollView>
        )}
        {editing !== undefined ? (
          <View style={styles.innerCard}>
            <Text style={styles.heading}>{editing ? 'Modifier l’étape' : 'Nouvelle étape'}</Text>
            <TextInput accessibilityLabel="Nom de l’étape" placeholder="Nom de l’étape" value={name} onChangeText={setName} style={styles.input} />
            <TextInput accessibilityLabel="Description de l’étape (facultative)" placeholder="Description (facultative)" value={description} onChangeText={setDescription} style={styles.input} />
            <TextInput accessibilityLabel="Jalon (AAAA-MM-JJ, facultatif)" placeholder="Jalon (AAAA-MM-JJ, facultatif)" value={milestone} onChangeText={setMilestone} style={styles.input} />
            <View style={styles.chipRow}>
              {statuses.map(value => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setStatus(value)}
                  style={[styles.pillButton, status === value && styles.pillButtonActive]}
                >
                  <Text style={[styles.pillButtonText, status === value && styles.pillButtonActiveText]}>
                    {status === value ? '✓ ' : ''}{value}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => void save()}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Enregistrer l’étape</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setEditing(undefined)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Annuler</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {proactiveReexamineIdea && !ideaReviewOpen ? (
        <View style={styles.step}>
          <Text style={styles.body}>
            Suggestion : souhaitez-vous réexaminer l’idée mise de côté « {proactiveReexamineIdea.content} » ?
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setIdeaReviewTab('archived');
                setIdeaReviewOpen(true);
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Réexaminer cette idée</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setProactiveReexamineIdea(null)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Plus tard</Text>
            </Pressable>
          </View>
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
              <Text style={styles.secondaryButtonText}>
                Examiner les idées en attente ({pendingIdeas.length})
              </Text>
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
              <Text style={styles.secondaryButtonText}>
                Idées mises de côté ({archivedIdeas.length})
              </Text>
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
        <Text style={styles.secondaryButtonText}>
          {historyOpen ? 'Masquer l’historique du projet' : 'Voir l’historique du projet'}
        </Text>
      </Pressable>
      {historyOpen ? (
        <ProjectHistoryPanel client={client} projectId={projectId} />
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, gap: 14 },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heading: { fontSize: 19, fontWeight: '800', color: '#16231D' },
  subheading: { fontSize: 15, fontWeight: '700', color: '#1B4D3E', marginTop: 10, marginBottom: 4 },
  title: { flex: 1, fontWeight: '700', color: '#16231D', fontSize: 15 },
  actionTitle: { fontSize: 18, fontWeight: '800', color: '#1B4D3E', marginTop: 6 },
  body: { fontSize: 14, color: '#32433B', marginTop: 6, lineHeight: 20 },
  metaText: { fontSize: 13, color: '#63756B', marginTop: 6 },
  progressBadge: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1B4D3E',
    backgroundColor: '#E5F0EA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  progressTrack: {
    width: '100%',
    height: 10,
    borderRadius: 999,
    backgroundColor: '#E3EBE5',
    overflow: 'hidden',
  },
  progressFill: {
    height: 10,
    borderRadius: 999,
    backgroundColor: '#1B4D3E',
  },
  priorityCard: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    shadowColor: '#132A1E',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    gap: 8,
  },
  innerCard: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    gap: 8,
  },
  stepsSection: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    gap: 8,
  },
  stepContextBadge: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: '#1B4D3E',
    backgroundColor: '#E5F0EA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  infoBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    borderLeftWidth: 3,
    borderLeftColor: '#1B4D3E',
    backgroundColor: '#F3F8F4',
  },
  infoLabel: { fontSize: 12, fontWeight: '700', color: '#1B4D3E', marginBottom: 2 },
  infoText: { fontSize: 14, color: '#2A3A32', lineHeight: 20 },
  step: {
    padding: 14,
    marginVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1EAE2',
    backgroundColor: '#FAFCFA',
  },
  stepHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  statusBadge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeDone: { backgroundColor: '#E5F0EA', color: '#1B4D3E' },
  statusBadgeCurrent: { backgroundColor: '#1B4D3E', color: '#FFFFFF' },
  statusBadgeUpcoming: { backgroundColor: '#EEF2EE', color: '#52635A' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  buttonStack: { gap: 8, marginTop: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quickChip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#C1D8C9',
    backgroundColor: '#EBF4EE',
  },
  quickChipText: { color: '#1B4D3E', fontSize: 13, fontWeight: '700' },
  pillButton: {
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  pillButtonText: { color: '#1B4D3E', fontSize: 13, fontWeight: '600' },
  pillButtonActive: { backgroundColor: '#1B4D3E', borderColor: '#1B4D3E' },
  pillButtonActiveText: { color: '#FFFFFF', fontWeight: '700' },
  pillButtonAccent: {
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  pillButtonAccentText: { color: '#1B4D3E', fontSize: 13, fontWeight: '700' },
  choiceList: { gap: 8, marginTop: 6 },
  choiceCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    marginTop: 6,
  },
  choiceCardSelected: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  choiceTrigger: { minHeight: 36, justifyContent: 'center' },
  choiceTitle: { fontSize: 14, fontWeight: '600', color: '#1B4D3E' },
  choiceTitleSelected: { fontWeight: '800', color: '#1B4D3E' },
  input: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginVertical: 6,
    fontSize: 15,
    color: '#16231D',
  },
  multiline: { minHeight: 88, paddingVertical: 10, textAlignVertical: 'top' },
  primaryButton: {
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#1B4D3E',
    borderRadius: 12,
    marginTop: 6,
  },
  primaryButtonText: { color: '#FFFFFF', textAlign: 'center', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    borderRadius: 12,
    marginTop: 6,
  },
  secondaryButtonText: { color: '#1B4D3E', textAlign: 'center', fontWeight: '600', fontSize: 14 },
  errorText: { color: '#9B2C2C', marginTop: 8, fontSize: 14 },
});
