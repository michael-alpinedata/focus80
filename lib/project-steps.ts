import type { SupabaseClient } from '@supabase/supabase-js';

export type StepStatus = 'Terminée' | 'En cours' | 'À venir';
export interface ProjectStep {
  id: string;
  project_id: string;
  name: string;
  description: string;
  milestone_date: string | null;
  status: StepStatus;
  position: number;
}
export type ProjectStepInput = Pick<ProjectStep, 'project_id' | 'name' | 'description' | 'milestone_date' | 'status'> & {
  weight?: number | null;
};
type Client = Pick<SupabaseClient, 'from' | 'rpc'>;
const fields = 'id, project_id, name, description, milestone_date, status, position';

export class ConfirmedStepsSaveError extends Error {
  constructor(message: string, readonly persistenceStarted: boolean) {
    super(message);
    this.name = 'ConfirmedStepsSaveError';
  }
}

function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
}

export function validateStep(input: ProjectStepInput): string | null {
  if (!input.name?.trim()) return 'Le nom de l’étape est requis.';
  if (!['Terminée', 'En cours', 'À venir'].includes(input.status)) return 'Choisissez un statut valide.';
  if (input.milestone_date && !isValidDate(input.milestone_date)) return 'La date doit être au format AAAA-MM-JJ.';
  if (input.weight !== undefined && input.weight !== null && (!Number.isFinite(input.weight) || input.weight <= 0)) return 'Le poids doit être un nombre positif.';
  return null;
}

export async function loadProjectSteps(client: Client, projectId: string): Promise<ProjectStep[]> {
  const { data, error } = await client.from('project_steps').select(fields).eq('project_id', projectId).order('position');
  if (error || !data) throw new Error('Impossible de charger le parcours.');
  return data as unknown as ProjectStep[];
}

export async function saveProjectStep(client: Client, input: ProjectStepInput, id?: string): Promise<ProjectStep> {
  const invalid = validateStep(input);
  if (invalid) throw new Error(invalid);
  const value = { ...input, name: input.name.trim(), description: input.description.trim(), milestone_date: input.milestone_date?.trim() || null };
  const query = client.from('project_steps');
  const { data, error } = await (id
    ? query.update(value).eq('id', id).eq('project_id', input.project_id).select(fields).single()
    : query.insert(value).select(fields).single());
  if (error || !data) throw new Error('Impossible d’enregistrer cette étape.');
  return data as unknown as ProjectStep;
}

export async function saveConfirmedProjectSteps(
  client: Client,
  projectId: string,
  steps: Array<Pick<ProjectStepInput, 'name' | 'description' | 'milestone_date'>>,
): Promise<ProjectStep[]> {
  if (!steps.length) throw new Error('Aucune étape à confirmer.');
  const confirmedSteps = steps.map((step, index) => ({
    project_id: projectId,
    ...step,
    status: index === 0 ? 'En cours' as const : 'À venir' as const,
    weight: 1,
  }));
  for (const step of confirmedSteps) {
    const invalid = validateStep(step);
    if (invalid) throw new Error(invalid);
  }

  let existingSteps: ProjectStep[];
  try {
    existingSteps = await loadProjectSteps(client, projectId);
  } catch {
    throw new ConfirmedStepsSaveError('Impossible de charger le parcours.', false);
  }
  const persistedPrefix = Math.min(existingSteps.length, confirmedSteps.length);
  for (let index = 0; index < persistedPrefix; index += 1) {
    const saved = existingSteps[index];
    const approved = confirmedSteps[index];
    if (
      saved.position !== index ||
      saved.name !== approved.name.trim() ||
      saved.description !== approved.description.trim() ||
      saved.milestone_date !== (approved.milestone_date?.trim() || null) ||
      saved.status !== approved.status
    ) {
      throw new ConfirmedStepsSaveError(
        'Le parcours enregistré ne correspond pas à cette proposition.',
        true,
      );
    }
  }
  if (persistedPrefix === confirmedSteps.length) return existingSteps;

  let persistenceStarted = existingSteps.length > 0;
  for (const step of confirmedSteps.slice(persistedPrefix)) {
    persistenceStarted = true;
    try {
      await saveProjectStep(client, step);
    } catch {
      throw new ConfirmedStepsSaveError(
        'Impossible d’enregistrer le parcours.',
        persistenceStarted,
      );
    }
  }
  try {
    return await loadProjectSteps(client, projectId);
  } catch {
    throw new ConfirmedStepsSaveError(
      'Impossible de charger le parcours.',
      true,
    );
  }
}

export async function reorderProjectSteps(client: Client, projectId: string, ids: string[]): Promise<void> {
  const { error } = await client.rpc('reorder_project_steps', { target_project_id: projectId, ordered_step_ids: ids });
  if (error) throw new Error('Impossible de réordonner le parcours.');
}

export async function completeProjectStep(client: Client, step: ProjectStep): Promise<void> {
  const { error } = await client.from('project_steps').update({ status: 'Terminée' }).eq('id', step.id).eq('project_id', step.project_id);
  if (error) throw new Error('Impossible de terminer cette étape.');
}

export async function loadProjectProgress(client: Client, projectId: string): Promise<number> {
  const { data, error } = await client.rpc('project_step_progress', { target_project_id: projectId });
  if (error || typeof data !== 'number' || !Number.isFinite(data)) throw new Error('Impossible de charger la progression.');
  return data;
}
