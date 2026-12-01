import type { SupabaseClient } from '@supabase/supabase-js';
import type { LifeDomain } from './life-domains';

export type ProjectType = 'À finalité' | 'Continu';
export type ProjectStatus = 'Actif' | 'Terminé';
export type ProjectImportance = 'Secondaire' | 'Important' | 'Prioritaire';

export function resolveImportanceForSave(
  existingValue: string | undefined,
  formValue: string,
  wasExplicitlyEdited: boolean,
): string {
  return existingValue !== undefined && !wasExplicitlyEdited
    ? existingValue
    : formValue;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  type: ProjectType;
  life_domain_id: string;
  importance: string;
  deadline: string | null;
  status: ProjectStatus;
  life_domain: LifeDomain;
}

export type ProjectInput = Omit<Project, 'id' | 'life_domain'>;
type ProjectClient = Pick<SupabaseClient, 'from'>;
const DETAILS = 'id, title, description, type, life_domain_id, importance, deadline, status, life_domain:life_domains(id, name, is_active)';

export function validateProjectInput(input: ProjectInput): string | null {
  if (!input?.title?.trim()) return 'Le titre est requis.';
  if (!['À finalité', 'Continu'].includes(input.type)) {
    return 'Choisissez un type de projet valide.';
  }
  if (!input.life_domain_id) return 'Choisissez un domaine.';
  if (!['Actif', 'Terminé'].includes(input.status)) {
    return 'Choisissez un statut de projet valide.';
  }
  if (input.deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.deadline)) {
      return 'La date d’échéance doit être au format AAAA-MM-JJ.';
    }
  }
  return null;
}

export async function loadProjects(client: ProjectClient): Promise<Project[]> {
  const { data, error } = await client.from('projects').select(DETAILS).order('created_at', { ascending: true });
  if (error || !data) throw new Error('Impossible de charger vos projets.');
  return data as unknown as Project[];
}

export async function saveProject(client: ProjectClient, input: ProjectInput, id?: string): Promise<Project> {
  const validationError = validateProjectInput(input);
  if (validationError) throw new Error(validationError);
  const normalizedInput: ProjectInput = {
    ...input,
    title: input.title.trim(),
    deadline: input.deadline?.trim() || null,
  };
  const query = client.from('projects');
  const { data, error } = await (id
    ? query.update(normalizedInput).eq('id', id).select(DETAILS).single()
    : query.insert(normalizedInput).select(DETAILS).single());
  if (error || !data) throw new Error('Impossible d’enregistrer ce projet.');
  return data as unknown as Project;
}
