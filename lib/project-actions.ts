import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextActionProposal } from './project-actions-ai';

export type ProjectActionStatus = 'Active' | 'Terminée' | 'Refusée';

export type ProjectAction = {
  id: string;
  project_id: string;
  step_id: string;
  title: string;
  description: string;
  completion_criteria: string;
  estimated_duration_minutes: number | null;
  status?: ProjectActionStatus;
  completed_at?: string | null;
};

type ProjectActionsClient = Pick<SupabaseClient, 'from'>;
export type ManualProjectActionInput = {
  title: string;
  description?: string;
  completion_criteria: string;
};

export type ActiveActionAdaptationInput = {
  title: string;
  description: string;
  completion_criteria: string;
  estimated_duration_minutes?: number | null;
};

const actionFields =
  'id, project_id, step_id, title, description, completion_criteria, estimated_duration_minutes';
const actionCompletionFields = `${actionFields}, status, completed_at`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    .test(value);
}

function parseProjectAction(value: unknown): ProjectAction | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.project_id !== 'string' ||
    typeof value.step_id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.completion_criteria !== 'string' ||
    (value.estimated_duration_minutes !== null &&
      (!Number.isSafeInteger(value.estimated_duration_minutes) ||
        (value.estimated_duration_minutes as number) <= 0))
  ) {
    return null;
  }
  return {
    id: value.id,
    project_id: value.project_id,
    step_id: value.step_id,
    title: value.title,
    description: value.description,
    completion_criteria: value.completion_criteria,
    estimated_duration_minutes: value.estimated_duration_minutes as number | null,
  };
}

function validateProposal(proposal: NextActionProposal): boolean {
  if (
    !isRecord(proposal) ||
    Object.keys(proposal).some(key => ![
      'title',
      'description',
      'completion_criteria',
      'estimated_duration_minutes',
    ].includes(key)) ||
    typeof proposal.title !== 'string' ||
    !proposal.title.trim() ||
    typeof proposal.description !== 'string' ||
    typeof proposal.completion_criteria !== 'string' ||
    !proposal.completion_criteria.trim() ||
    (proposal.estimated_duration_minutes !== undefined &&
      (!Number.isSafeInteger(proposal.estimated_duration_minutes) ||
        proposal.estimated_duration_minutes <= 0))
  ) {
    return false;
  }
  return true;
}

function validateManualAction(input: ManualProjectActionInput): boolean {
  return (
    isRecord(input) &&
    typeof input.title === 'string' &&
    !!input.title.trim() &&
    (input.description === undefined || typeof input.description === 'string') &&
    typeof input.completion_criteria === 'string' &&
    !!input.completion_criteria.trim()
  );
}

async function insertActiveProjectAction(
  client: ProjectActionsClient,
  projectId: string,
  stepId: string,
  action: {
    title: string;
    description: string;
    completion_criteria: string;
    estimated_duration_minutes: number | null;
  },
): Promise<ProjectAction> {
  const { data, error } = await client
    .from('project_actions')
    .insert({
      project_id: projectId,
      step_id: stepId,
      title: action.title,
      description: action.description,
      completion_criteria: action.completion_criteria,
      estimated_duration_minutes: action.estimated_duration_minutes,
    })
    .select(actionFields)
    .single();
  if (!error && data) {
    const savedAction = parseProjectAction(data);
    if (
      savedAction &&
      savedAction.project_id === projectId &&
      savedAction.step_id === stepId
    ) {
      return savedAction;
    }
  }

  const concurrentAction = await loadActiveProjectAction(client, projectId);
  if (concurrentAction) return concurrentAction;
  throw new Error('Impossible d’enregistrer l’action.');
}

export async function loadActiveProjectAction(
  client: ProjectActionsClient,
  projectId: string,
): Promise<ProjectAction | null> {
  const { data, error } = await client
    .from('project_actions')
    .select(actionFields)
    .eq('project_id', projectId)
    .eq('status', 'Active')
    .maybeSingle();
  if (error) throw new Error('Impossible de charger l’action.');
  if (data === null) return null;
  const action = parseProjectAction(data);
  if (!action || action.project_id !== projectId) {
    throw new Error('Impossible de charger l’action.');
  }
  return action;
}

export async function confirmNextProjectAction(
  client: ProjectActionsClient,
  projectId: string,
  stepId: string,
  proposal: NextActionProposal,
): Promise<ProjectAction> {
  if (
    !isUuid(projectId) ||
    !isUuid(stepId) ||
    !validateProposal(proposal)
  ) {
    throw new Error('La proposition de prochaine action est invalide.');
  }

  const existingAction = await loadActiveProjectAction(client, projectId);
  if (existingAction) return existingAction;

  const { data: currentStep, error: stepError } = await client
    .from('project_steps')
    .select('id')
    .eq('id', stepId)
    .eq('project_id', projectId)
    .eq('status', 'En cours')
    .maybeSingle();
  if (stepError || !currentStep) {
    throw new Error('L’étape en cours de ce projet est indisponible.');
  }

  return insertActiveProjectAction(client, projectId, stepId, {
    title: proposal.title.trim(),
    description: proposal.description,
    completion_criteria: proposal.completion_criteria.trim(),
    estimated_duration_minutes: proposal.estimated_duration_minutes ?? null,
  });
}

export async function refuseNextProjectAction(
  client: ProjectActionsClient,
  projectId: string,
  stepId: string,
  proposal: NextActionProposal,
  rejectionReason?: string,
): Promise<ProjectAction> {
  if (
    !isUuid(projectId) ||
    !isUuid(stepId) ||
    !validateProposal(proposal) ||
    (rejectionReason !== undefined && typeof rejectionReason !== 'string')
  ) {
    throw new Error('La proposition à refuser est invalide.');
  }

  if (await loadActiveProjectAction(client, projectId)) {
    throw new Error('Une action est déjà active pour ce projet.');
  }

  const { data: currentStep, error: stepError } = await client
    .from('project_steps')
    .select('id')
    .eq('id', stepId)
    .eq('project_id', projectId)
    .eq('status', 'En cours')
    .maybeSingle();
  if (stepError || !currentStep) {
    throw new Error('L’étape en cours de ce projet est indisponible.');
  }

  const reason = rejectionReason?.trim() || null;
  const { data, error } = await client
    .from('project_actions')
    .insert({
      project_id: projectId,
      step_id: stepId,
      title: proposal.title,
      description: proposal.description,
      completion_criteria: proposal.completion_criteria,
      estimated_duration_minutes: proposal.estimated_duration_minutes ?? null,
      status: 'Refusée',
      rejection_reason: reason,
      completed_at: null,
    })
    .select(actionFields)
    .single();
  const refusedAction = !error && data ? parseProjectAction(data) : null;
  if (
    !refusedAction ||
    refusedAction.project_id !== projectId ||
    refusedAction.step_id !== stepId
  ) {
    throw new Error('Impossible de conserver cette proposition refusée.');
  }
  return refusedAction;
}

export async function createManualProjectAction(
  client: ProjectActionsClient,
  projectId: string,
  stepId: string,
  input: ManualProjectActionInput,
): Promise<ProjectAction> {
  if (
    !isUuid(projectId) ||
    !isUuid(stepId) ||
    !validateManualAction(input)
  ) {
    throw new Error('L’action manuelle est invalide.');
  }

  const existingAction = await loadActiveProjectAction(client, projectId);
  if (existingAction) return existingAction;

  const { data: selectedStep, error: stepError } = await client
    .from('project_steps')
    .select('id, status')
    .eq('id', stepId)
    .eq('project_id', projectId)
    .maybeSingle();
  if (
    stepError ||
    !selectedStep ||
    (selectedStep.status !== 'En cours' && selectedStep.status !== 'À venir')
  ) {
    throw new Error('Choisissez une étape en cours ou à venir de ce projet.');
  }

  return insertActiveProjectAction(client, projectId, stepId, {
    title: input.title.trim(),
    description: input.description?.trim() ?? '',
    completion_criteria: input.completion_criteria.trim(),
    estimated_duration_minutes: null,
  });
}

function parseProjectActionWithStatus(value: unknown): ProjectAction | null {
  const base = parseProjectAction(value);
  if (!base || !isRecord(value)) return null;
  const status = value.status;
  if (
    status !== undefined &&
    status !== 'Active' &&
    status !== 'Terminée' &&
    status !== 'Refusée'
  ) {
    return null;
  }
  if (
    value.completed_at !== undefined &&
    value.completed_at !== null &&
    typeof value.completed_at !== 'string'
  ) {
    return null;
  }
  return {
    ...base,
    ...(status !== undefined ? { status } : {}),
    ...(value.completed_at !== undefined
      ? { completed_at: value.completed_at }
      : {}),
  };
}

export async function completeProjectActionAt80(
  client: ProjectActionsClient,
  projectId: string,
  actionId: string,
): Promise<ProjectAction> {
  if (
    typeof projectId !== 'string' ||
    !projectId.trim() ||
    typeof actionId !== 'string' ||
    !actionId.trim()
  ) {
    throw new Error('Identifiants invalides pour valider cette action.');
  }

  const { data: existing, error: fetchError } = await client
    .from('project_actions')
    .select(actionCompletionFields)
    .eq('id', actionId)
    .eq('project_id', projectId)
    .maybeSingle();

  if (fetchError) {
    throw new Error('Impossible de valider cette action à 80 %.');
  }
  if (!existing) {
    throw new Error('Action introuvable pour ce projet.');
  }

  const existingAction = parseProjectActionWithStatus(existing);
  if (!existingAction || existingAction.project_id !== projectId) {
    throw new Error('Impossible de valider cette action à 80 %.');
  }
  if (existingAction.status === 'Terminée') {
    return existingAction;
  }
  if (existingAction.status === 'Refusée') {
    throw new Error('Une action refusée ne peut pas être validée.');
  }

  const completedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await client
    .from('project_actions')
    .update({
      status: 'Terminée',
      completed_at: completedAt,
    })
    .eq('id', actionId)
    .eq('project_id', projectId)
    .eq('status', 'Active')
    .select(actionCompletionFields)
    .maybeSingle();

  if (updateError) {
    throw new Error('Impossible de valider cette action à 80 %.');
  }

  if (updated) {
    const parsedUpdated = parseProjectActionWithStatus(updated);
    if (parsedUpdated) {
      return {
        ...parsedUpdated,
        status: parsedUpdated.status ?? 'Terminée',
        completed_at: parsedUpdated.completed_at ?? completedAt,
      };
    }
  }

  const { data: rechecked, error: recheckError } = await client
    .from('project_actions')
    .select(actionCompletionFields)
    .eq('id', actionId)
    .eq('project_id', projectId)
    .maybeSingle();
  const parsedRechecked =
    !recheckError && rechecked ? parseProjectActionWithStatus(rechecked) : null;
  if (parsedRechecked && parsedRechecked.status === 'Terminée') {
    return parsedRechecked;
  }

  throw new Error('Impossible de valider cette action à 80 %.');
}

export async function updateActiveProjectAction(
  client: ProjectActionsClient,
  projectId: string,
  actionId: string,
  adaptation: ActiveActionAdaptationInput,
): Promise<ProjectAction> {
  if (
    typeof projectId !== 'string' ||
    !projectId.trim() ||
    typeof actionId !== 'string' ||
    !actionId.trim() ||
    !isRecord(adaptation) ||
    typeof adaptation.title !== 'string' ||
    !adaptation.title.trim() ||
    typeof adaptation.description !== 'string' ||
    typeof adaptation.completion_criteria !== 'string' ||
    !adaptation.completion_criteria.trim() ||
    (adaptation.estimated_duration_minutes !== undefined &&
      adaptation.estimated_duration_minutes !== null &&
      (!Number.isSafeInteger(adaptation.estimated_duration_minutes) ||
        adaptation.estimated_duration_minutes <= 0))
  ) {
    throw new Error('L’adaptation de l’action est invalide.');
  }

  const { data, error } = await client
    .from('project_actions')
    .update({
      title: adaptation.title.trim(),
      description: adaptation.description.trim(),
      completion_criteria: adaptation.completion_criteria.trim(),
      estimated_duration_minutes:
        adaptation.estimated_duration_minutes ?? null,
    })
    .eq('id', actionId)
    .eq('project_id', projectId)
    .eq('status', 'Active')
    .select(actionCompletionFields)
    .single();

  const updated = !error && data ? parseProjectActionWithStatus(data) : null;
  if (!updated || updated.project_id !== projectId) {
    throw new Error('Impossible de mettre à jour l’action active.');
  }
  return updated;
}
