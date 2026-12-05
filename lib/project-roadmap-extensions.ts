import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextActionProposal } from './project-actions-ai';
import { loadProjectIdeas, type ProjectIdea } from './project-ideas';
import type { ProjectWithOptionalActivity } from './project-recommendation';
import { saveProjectStep, type ProjectStep } from './project-steps';
import type { Project } from './projects';

export const LONG_INTERRUPTION_DAYS = 7;

export interface HistoryActionItem {
  id: string;
  title: string;
  description: string;
  completion_criteria: string;
  status: 'Terminée' | 'Refusée';
  rejection_reason: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface ProjectHistoryData {
  completedActions: HistoryActionItem[];
  refusedActions: HistoryActionItem[];
  sidelinedIdeas: ProjectIdea[];
}

export interface StepMilestoneProposal {
  step_name: string;
  milestone_date: string | null;
}

export interface DeadlineProposalResult {
  assistant_message: string;
  proposal: {
    deadline: string | null;
    step_milestones: StepMilestoneProposal[];
  } | null;
}

export interface RestRescheduleItem {
  project_id: string;
  project_title: string;
  current_deadline: string | null;
  proposed_deadline: string | null;
  steps: Array<{
    step_id: string;
    step_name: string;
    current_milestone: string | null;
    proposed_milestone: string | null;
  }>;
}

export interface RestRescheduleResult {
  assistant_message: string;
  changes: RestRescheduleItem[];
}

export interface RoadmapRevisionStepProposal {
  action: 'keep' | 'update' | 'add';
  target_step_name?: string | null;
  name: string;
  description: string;
  milestone_date: string | null;
}

export interface RoadmapRevisionResult {
  assistant_message: string;
  proposal: {
    steps: RoadmapRevisionStepProposal[];
  } | null;
}

export interface ProjectRepriseResult {
  assistant_message: string;
  question: string | null;
  quick_choices: string[];
  suggested_action: NextActionProposal | null;
}

export interface ProjectClosureReviewResult {
  assistant_message: string;
  ready_to_close: boolean;
  suggested_adjustment_step: {
    name: string;
    description: string;
  } | null;
}

export type RoadmapExtensionsClient = Pick<
  Partial<SupabaseClient>,
  'from' | 'rpc' | 'functions'
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingRouteError(error: unknown): boolean {
  if (!error) return false;
  if (isRecord(error)) {
    if (error.status === 404) return true;
    if (isRecord(error.context) && error.context.status === 404) return true;
    const msg = typeof error.message === 'string' ? error.message : '';
    if (/404|not found|unknown path|unknown operation/i.test(msg)) return true;
  }
  if (error instanceof Error) {
    return /404|not found|unknown path|unknown operation/i.test(error.message);
  }
  return false;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function hasMilestoneAfterDeadline(
  deadline: string | null,
  milestones: Array<string | null>,
): boolean {
  if (!deadline || !isValidIsoDate(deadline)) return false;
  return milestones.some(
    (item) => item !== null && isValidIsoDate(item) && item > deadline,
  );
}

export function isProjectLongInterruptionEligible(
  project: ProjectWithOptionalActivity,
  now: Date = new Date(),
  thresholdDays: number = LONG_INTERRUPTION_DAYS,
): boolean {
  if (project.status !== 'Actif') return false;
  const activity = project.last_activity_at ?? project.created_at ?? null;
  if (!activity) return false;
  const elapsedMs = now.getTime() - new Date(activity).getTime();
  return elapsedMs >= thresholdDays * 24 * 60 * 60 * 1000;
}

export async function loadProjectHistory(
  client: RoadmapExtensionsClient,
  projectId: string,
): Promise<ProjectHistoryData> {
  const [actionsRes, ideas] = await Promise.all([
    typeof client.from === 'function'
      ? client
          .from('project_actions')
          .select(
            'id, title, description, completion_criteria, status, rejection_reason, completed_at, updated_at',
          )
          .eq('project_id', projectId)
          .in('status', ['Terminée', 'Refusée'])
          .order('updated_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    loadProjectIdeas(client as Parameters<typeof loadProjectIdeas>[0], projectId),
  ]);

  if (actionsRes.error) {
    throw new Error('Impossible de charger l’historique du projet.');
  }

  const rows = (actionsRes.data ?? []) as HistoryActionItem[];
  return {
    completedActions: rows.filter((item) => item.status === 'Terminée'),
    refusedActions: rows.filter((item) => item.status === 'Refusée'),
    sidelinedIdeas: ideas.filter((idea) => idea.status === 'Mise de côté'),
  };
}

export async function requestDeadlineProposal(
  client: RoadmapExtensionsClient,
  project: Project,
  steps: ProjectStep[],
  message?: string,
): Promise<DeadlineProposalResult> {
  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/deadline-proposal',
        {
          body: {
            input: {
              project_id: project.id,
              ...(message?.trim() ? { message: message.trim() } : {}),
            },
          },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'deadline_proposal' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string'
        ) {
          return {
            assistant_message: res.assistant_message,
            proposal: isRecord(res.proposal)
              ? {
                  deadline:
                    typeof res.proposal.deadline === 'string'
                      ? res.proposal.deadline
                      : null,
                  step_milestones: Array.isArray(res.proposal.step_milestones)
                    ? (res.proposal.step_milestones as StepMilestoneProposal[])
                    : [],
                }
              : null,
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de proposer des échéances.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de proposer des échéances.');
      }
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const openSteps = steps.filter((step) => step.status !== 'Terminée');
  const suggestedGlobal =
    project.type === 'Continu'
      ? null
      : addDaysIso(todayIso, Math.max(7, openSteps.length * 7));

  return {
    assistant_message:
      project.type === 'Continu'
        ? 'Projet continu : aucune échéance finale imposée, voici des jalons indicatifs facultatifs.'
        : 'Voici une proposition facultative d’échéance et de jalons que vous pouvez ajuster ou supprimer.',
    proposal: {
      deadline: suggestedGlobal,
      step_milestones: openSteps.map((step, idx) => ({
        step_name: step.name,
        milestone_date: addDaysIso(todayIso, (idx + 1) * 7),
      })),
    },
  };
}

export async function applyValidatedDeadlines(
  client: RoadmapExtensionsClient,
  project: Project,
  steps: ProjectStep[],
  selection: {
    globalDeadline: string | null;
    stepMilestones: Record<string, string | null>;
  },
): Promise<void> {
  if (
    selection.globalDeadline !== null &&
    !isValidIsoDate(selection.globalDeadline)
  ) {
    throw new Error('L’échéance globale doit être au format AAAA-MM-JJ.');
  }
  for (const [, dateVal] of Object.entries(selection.stepMilestones)) {
    if (dateVal !== null && !isValidIsoDate(dateVal)) {
      throw new Error('Chaque jalon doit être au format AAAA-MM-JJ.');
    }
  }

  if (typeof client.from !== 'function') return;

  const { error: projErr } = await client
    .from('projects')
    .update({ deadline: selection.globalDeadline })
    .eq('id', project.id);
  if (projErr) {
    throw new Error('Impossible d’enregistrer l’échéance globale.');
  }

  for (const step of steps) {
    if (step.status === 'Terminée') continue;
    if (!(step.id in selection.stepMilestones)) continue;
    const nextDate = selection.stepMilestones[step.id];
    const { error: stepErr } = await client
      .from('project_steps')
      .update({ milestone_date: nextDate })
      .eq('id', step.id)
      .eq('project_id', project.id);
    if (stepErr) {
      throw new Error('Impossible d’enregistrer un jalon d’étape.');
    }
  }
}

export async function requestRestDayReschedule(
  client: RoadmapExtensionsClient,
  localDate: string,
  projectsWithSteps: Array<{ project: Project; steps: ProjectStep[] }>,
): Promise<RestRescheduleResult> {
  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/rest-reschedule',
        {
          body: { input: { rest_date: localDate } },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'rest_reschedule' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string' &&
          Array.isArray(res.changes)
        ) {
          return {
            assistant_message: res.assistant_message,
            changes: res.changes as RestRescheduleItem[],
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de recalculer les échéances.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de recalculer les échéances.');
      }
    }
  }

  const changes: RestRescheduleItem[] = [];
  for (const { project, steps } of projectsWithSteps) {
    if (project.status !== 'Actif') continue;
    const datedSteps = steps.filter(
      (step) => step.status !== 'Terminée' && step.milestone_date !== null,
    );
    if (!project.deadline && datedSteps.length === 0) continue;

    changes.push({
      project_id: project.id,
      project_title: project.title,
      current_deadline: project.deadline,
      proposed_deadline: project.deadline ? addDaysIso(project.deadline, 1) : null,
      steps: datedSteps.map((step) => ({
        step_id: step.id,
        step_name: step.name,
        current_milestone: step.milestone_date,
        proposed_milestone: step.milestone_date
          ? addDaysIso(step.milestone_date, 1)
          : null,
      })),
    });
  }

  return {
    assistant_message:
      changes.length > 0
        ? 'Suite à votre journée de repos, voici une proposition de décalage d’un jour sur les dates concernées.'
        : 'Aucune échéance ou jalon daté à ajuster après votre journée de repos.',
    changes,
  };
}

export async function applyRestRescheduleSelections(
  client: RoadmapExtensionsClient,
  acceptedChanges: RestRescheduleItem[],
): Promise<void> {
  if (typeof client.from !== 'function') return;

  for (const item of acceptedChanges) {
    if (item.proposed_deadline !== null) {
      const { error } = await client
        .from('projects')
        .update({ deadline: item.proposed_deadline })
        .eq('id', item.project_id);
      if (error) throw new Error('Impossible de mettre à jour une échéance.');
    }
    for (const step of item.steps) {
      if (step.proposed_milestone !== null) {
        const { error } = await client
          .from('project_steps')
          .update({ milestone_date: step.proposed_milestone })
          .eq('id', step.step_id)
          .eq('project_id', item.project_id);
        if (error) throw new Error('Impossible de mettre à jour un jalon.');
      }
    }
  }
}

export async function requestRoadmapRevision(
  client: RoadmapExtensionsClient,
  projectId: string,
  steps: ProjectStep[],
  message: string,
): Promise<RoadmapRevisionResult> {
  if (!message.trim()) {
    throw new Error('Précisez ce que vous souhaitez ajuster dans le parcours.');
  }

  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/roadmap-revision',
        {
          body: { input: { project_id: projectId, message: message.trim() } },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'roadmap_revision' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string'
        ) {
          return {
            assistant_message: res.assistant_message,
            proposal: isRecord(res.proposal) && Array.isArray(res.proposal.steps)
              ? { steps: res.proposal.steps as RoadmapRevisionStepProposal[] }
              : null,
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de proposer une révision du parcours.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de proposer une révision du parcours.');
      }
    }
  }

  const remainingSteps = steps.filter((step) => step.status !== 'Terminée');
  return {
    assistant_message:
      'Voici une proposition de révision des étapes restantes (les étapes déjà terminées restent intactes).',
    proposal: {
      steps: [
        ...remainingSteps.map((step) => ({
          action: 'update' as const,
          target_step_name: step.name,
          name: step.name,
          description: step.description,
          milestone_date: step.milestone_date,
        })),
        {
          action: 'add' as const,
          name: 'Étape de consolidation',
          description: `Ajustement demandé : ${message.trim().slice(0, 120)}`,
          milestone_date: null,
        },
      ],
    },
  };
}

export async function applyRoadmapRevisionSteps(
  client: RoadmapExtensionsClient,
  projectId: string,
  existingSteps: ProjectStep[],
  approvedProposals: RoadmapRevisionStepProposal[],
): Promise<void> {
  const hasCurrent = existingSteps.some((s) => s.status === 'En cours');
  let assignedCurrent = hasCurrent;

  for (const prop of approvedProposals) {
    if (prop.action === 'keep') continue;

    if (prop.action === 'update') {
      const target = existingSteps.find(
        (s) =>
          s.status !== 'Terminée' &&
          s.name === (prop.target_step_name ?? prop.name),
      );
      if (target) {
        await saveProjectStep(
          client as Parameters<typeof saveProjectStep>[0],
          {
            project_id: projectId,
            name: prop.name,
            description: prop.description,
            milestone_date: prop.milestone_date,
            status: target.status,
          },
          target.id,
        );
      }
      continue;
    }

    if (prop.action === 'add') {
      const nextStatus = assignedCurrent ? 'À venir' : 'En cours';
      assignedCurrent = true;
      await saveProjectStep(client as Parameters<typeof saveProjectStep>[0], {
        project_id: projectId,
        name: prop.name,
        description: prop.description,
        milestone_date: prop.milestone_date,
        status: nextStatus,
      });
    }
  }
}

export async function requestProjectReprise(
  client: RoadmapExtensionsClient,
  project: Project,
  steps: ProjectStep[],
  message?: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
): Promise<ProjectRepriseResult> {
  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/project-reprise',
        {
          body: {
            input: {
              project_id: project.id,
              ...(message?.trim() ? { message: message.trim() } : {}),
              ...(history.length ? { history } : {}),
            },
          },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'project_reprise' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string'
        ) {
          return {
            assistant_message: res.assistant_message,
            question: typeof res.question === 'string' ? res.question : null,
            quick_choices: Array.isArray(res.quick_choices)
              ? res.quick_choices.filter((c): c is string => typeof c === 'string')
              : [],
            suggested_action: isRecord(res.suggested_action)
              ? (res.suggested_action as NextActionProposal)
              : null,
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de préparer la reprise du projet.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de préparer la reprise du projet.');
      }
    }
  }

  const currentStep = steps.find((s) => s.status === 'En cours') ?? steps[0];
  if (history.length === 0 && !message?.trim()) {
    return {
      assistant_message: `Bon retour sur « ${project.title} ». Avant de reprendre, ce projet correspond-il toujours à votre envie actuelle ?`,
      question: 'Où en est votre envie sur ce projet aujourd’hui ?',
      quick_choices: [
        'Toujours pertinent, je reprends doucement',
        'J’ai besoin d’une toute petite action facile',
      ],
      suggested_action: {
        title: currentStep
          ? `Relire l’étape « ${currentStep.name} » (5 min)`
          : 'Faire un point rapide de 5 minutes',
        description: 'Un premier pas léger pour retrouver vos repères.',
        completion_criteria:
          'Identifier la prochaine micro-action utile à 80 %.',
        estimated_duration_minutes: 5,
      },
    };
  }

  return {
    assistant_message:
      'Très bien, commençons par une petite action facile de reprise sans pression.',
    question: null,
    quick_choices: [],
    suggested_action: {
      title: currentStep
        ? `Premier petit pas sur « ${currentStep.name} »`
        : 'Préparer un premier petit pas',
      description: message?.trim()
        ? `Adapté à votre retour : ${message.trim().slice(0, 120)}`
        : 'Action légère de reconnexion.',
      completion_criteria: 'Un premier jalon concret est posé à 80 %.',
      estimated_duration_minutes: 10,
    },
  };
}

export async function requestProjectClosureReview(
  client: RoadmapExtensionsClient,
  project: Project,
  steps: ProjectStep[],
  message?: string,
): Promise<ProjectClosureReviewResult> {
  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/project-closure-review',
        {
          body: {
            input: {
              project_id: project.id,
              ...(message?.trim() ? { message: message.trim() } : {}),
            },
          },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'project_closure_review' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string'
        ) {
          return {
            assistant_message: res.assistant_message,
            ready_to_close: res.ready_to_close === true,
            suggested_adjustment_step: isRecord(res.suggested_adjustment_step)
              ? {
                  name: String(res.suggested_adjustment_step.name ?? ''),
                  description: String(
                    res.suggested_adjustment_step.description ?? '',
                  ),
                }
              : null,
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de réaliser le bilan final.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de réaliser le bilan final.');
      }
    }
  }

  const completedCount = steps.filter((s) => s.status === 'Terminée').length;
  if (message?.trim()) {
    return {
      assistant_message: `Merci pour votre retour. Si vous souhaitez encore ajuster quelque chose, vous pouvez ajouter une dernière étape ou clôturer dès maintenant.`,
      ready_to_close: true,
      suggested_adjustment_step: {
        name: 'Ajustement final',
        description: message.trim().slice(0, 200),
      },
    };
  }

  return {
    assistant_message: `Bravo : les ${completedCount} étapes de « ${project.title} » sont terminées. Le résultat obtenu à 80 % remplit-il votre objectif ?`,
    ready_to_close: true,
    suggested_adjustment_step: null,
  };
}

export async function confirmProjectClosure(
  client: RoadmapExtensionsClient,
  projectId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('projects')
    .update({ status: 'Terminé' })
    .eq('id', projectId);
  if (error) {
    throw new Error('Impossible de clôturer ce projet.');
  }
}
