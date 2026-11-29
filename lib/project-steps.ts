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

export function validateStep(input: ProjectStepInput): string | null {
  if (!input.name?.trim()) return 'Le nom de l’étape est requis.';
  if (!['Terminée', 'En cours', 'À venir'].includes(input.status)) return 'Choisissez un statut valide.';
  if (input.milestone_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.milestone_date)) return 'La date doit être au format AAAA-MM-JJ.';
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
