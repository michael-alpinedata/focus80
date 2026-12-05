import type { SupabaseClient } from '@supabase/supabase-js';
import {
  loadEnergyCheckIns,
  saveEnergyCheckIn,
  type EnergyCheckIn,
  type MentalState,
} from './energy-check-ins';
import {
  loadProjectIdeas,
  type ProjectIdea,
} from './project-ideas';
import {
  loadRecommendationFeedback,
  type ProjectRecommendationFeedback,
} from './project-recommendation';
import { loadProjects, type Project } from './projects';
import {
  loadPreferenceProposals,
  loadUserSettings,
  saveUserSettings,
  type PreferenceProposal,
  type UserSettings,
} from './user-settings';

export interface MemoryActionItem {
  id: string;
  project_id: string;
  step_id: string;
  title: string;
  description: string;
  completion_criteria: string;
  status: 'Terminée' | 'Refusée';
  rejection_reason: string | null;
  completed_at: string | null;
}

export interface UserMemorySnapshot {
  projects: Project[];
  completedActions: MemoryActionItem[];
  refusedActions: MemoryActionItem[];
  recommendationFeedback: ProjectRecommendationFeedback[];
  sidelinedIdeas: ProjectIdea[];
  checkIns: EnergyCheckIn[];
  settings: UserSettings;
  preferenceProposals: PreferenceProposal[];
}

export type UserMemoryClient = Pick<Partial<SupabaseClient>, 'from'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingRelationError(error: unknown): boolean {
  if (!error) return false;
  const text =
    error instanceof Error
      ? error.message
      : isRecord(error) && typeof error.message === 'string'
        ? error.message
        : '';
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist|schema cache|could not find the table/i.test(text)
  );
}

export async function loadUserMemorySnapshot(
  client: UserMemoryClient,
  userId: string,
): Promise<UserMemorySnapshot> {
  const [projects, checkIns, recommendationFeedback, settings, preferenceProposals] =
    await Promise.all([
      typeof client.from === 'function'
        ? loadProjects(client as Pick<SupabaseClient, 'from'>)
        : Promise.resolve([] as Project[]),
      typeof client.from === 'function'
        ? loadEnergyCheckIns(client as Pick<SupabaseClient, 'from'>)
        : Promise.resolve([] as EnergyCheckIn[]),
      loadRecommendationFeedback(client),
      loadUserSettings(client, userId),
      loadPreferenceProposals(client, userId),
    ]);

  let actionsRows: MemoryActionItem[] = [];
  if (typeof client.from === 'function') {
    const { data, error } = await client
      .from('project_actions')
      .select(
        'id, project_id, step_id, title, description, completion_criteria, status, rejection_reason, completed_at',
      )
      .in('status', ['Terminée', 'Refusée'])
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error('Impossible de charger l’historique des actions.');
    }
    actionsRows = (data ?? []) as MemoryActionItem[];
  }

  const ideasPerProject = await Promise.all(
    projects.map((p) => loadProjectIdeas(client, p.id).catch(() => [])),
  );
  const sidelinedIdeas = ideasPerProject
    .flat()
    .filter((idea) => idea.status === 'Mise de côté');

  return {
    projects,
    completedActions: actionsRows.filter((a) => a.status === 'Terminée'),
    refusedActions: actionsRows.filter((a) => a.status === 'Refusée'),
    recommendationFeedback,
    sidelinedIdeas,
    checkIns,
    settings,
    preferenceProposals,
  };
}

export async function updateMemoryProject(
  client: UserMemoryClient,
  projectId: string,
  patch: { title?: string; description?: string },
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const payload: Record<string, string> = {};
  if (patch.title !== undefined) {
    if (!patch.title.trim()) throw new Error('Le titre du projet est requis.');
    payload.title = patch.title.trim();
  }
  if (patch.description !== undefined) {
    payload.description = patch.description;
  }
  const { error } = await client
    .from('projects')
    .update(payload)
    .eq('id', projectId);
  if (error) throw new Error('Impossible de modifier ce projet.');
}

export async function deleteMemoryProject(
  client: UserMemoryClient,
  projectId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  // Delete dependent rows with ON DELETE RESTRICT cleanly before deleting project.
  for (const table of [
    'work_sessions',
    'project_actions',
    'project_ideas',
    'project_recommendation_feedback',
  ]) {
    try {
      const column =
        table === 'project_recommendation_feedback'
          ? 'recommended_project_id'
          : 'project_id';
      const { error } = await client.from(table).delete().eq(column, projectId);
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de supprimer les données liées au projet.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de supprimer les données liées au projet.');
      }
    }
  }
  const { error } = await client.from('projects').delete().eq('id', projectId);
  if (error) throw new Error('Impossible de supprimer ce projet.');
}

export async function updateMemoryAction(
  client: UserMemoryClient,
  actionId: string,
  patch: { title?: string; rejection_reason?: string | null },
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const payload: Record<string, string | null> = {};
  if (patch.title !== undefined) {
    if (!patch.title.trim()) throw new Error('Le titre est requis.');
    payload.title = patch.title.trim();
  }
  if (patch.rejection_reason !== undefined) {
    payload.rejection_reason = patch.rejection_reason?.trim() || null;
  }
  const { error } = await client
    .from('project_actions')
    .update(payload)
    .eq('id', actionId);
  if (error) throw new Error('Impossible de modifier cette action.');
}

export async function deleteMemoryAction(
  client: UserMemoryClient,
  actionId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('project_actions')
    .delete()
    .eq('id', actionId);
  if (error) throw new Error('Impossible de supprimer cette action.');
}

export async function updateMemoryRecommendationFeedbackReason(
  client: UserMemoryClient,
  feedbackId: string,
  reason: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('project_recommendation_feedback')
    .update({ reason: reason.trim() || null })
    .eq('id', feedbackId);
  if (error && !isMissingRelationError(error)) {
    throw new Error('Impossible de modifier ce retour de recommandation.');
  }
}

export async function deleteMemoryRecommendationFeedback(
  client: UserMemoryClient,
  feedbackId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('project_recommendation_feedback')
    .delete()
    .eq('id', feedbackId);
  if (error && !isMissingRelationError(error)) {
    throw new Error('Impossible de supprimer ce retour de recommandation.');
  }
}

export async function updateMemoryIdea(
  client: UserMemoryClient,
  ideaId: string,
  content: string,
): Promise<void> {
  if (!content.trim()) throw new Error('Le texte de l’idée est requis.');
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('project_ideas')
    .update({ content: content.trim() })
    .eq('id', ideaId);
  if (error && !isMissingRelationError(error)) {
    throw new Error('Impossible de modifier cette idée.');
  }
}

export async function deleteMemoryIdea(
  client: UserMemoryClient,
  ideaId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('project_ideas')
    .delete()
    .eq('id', ideaId);
  if (error && !isMissingRelationError(error)) {
    throw new Error('Impossible de supprimer cette idée.');
  }
}

export async function updateMemoryCheckIn(
  client: UserMemoryClient,
  checkInId: string,
  energy: number,
  mentalStates: MentalState[],
): Promise<void> {
  if (typeof client.from !== 'function') return;
  await saveEnergyCheckIn(
    client as Pick<SupabaseClient, 'from'>,
    { energy, mental_states: mentalStates },
    checkInId,
  );
}

export async function deleteMemoryCheckIn(
  client: UserMemoryClient,
  checkInId: string,
): Promise<void> {
  if (typeof client.from !== 'function') return;
  const { error } = await client
    .from('energy_check_ins')
    .delete()
    .eq('id', checkInId);
  if (error) throw new Error('Impossible de supprimer ce check-in.');
}

export async function resetMemoryPreferences(
  client: UserSettingsClientCompatible,
  userId: string,
): Promise<UserSettings> {
  return saveUserSettings(client, userId, {
    contextual_notifications_enabled: true,
    interaction_preference: 'Texte',
  });
}

type UserSettingsClientCompatible = UserMemoryClient;
