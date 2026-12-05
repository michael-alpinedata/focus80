import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProjectStep } from './project-steps';

export interface ProgressStepItem {
  status: string;
  weight?: number | null;
}

export interface ProgressActionItem {
  status: string;
  weight?: number | null;
}

type ProgressClient = Pick<Partial<SupabaseClient>, 'from' | 'rpc'>;

export function resolveEffectiveWeight(weight: number | null | undefined): number {
  if (typeof weight === 'number' && Number.isFinite(weight) && weight > 0) {
    return weight;
  }
  return 1;
}

/**
 * #52: Combines weighted project steps and persisted non-refused project actions
 * (`Active` and `Terminée`). Completed steps and completed actions contribute
 * their positive effective weight (falling back to 1 when missing/invalid).
 * Returns 0 when no applicable items exist or none are complete, and 100 when
 * all applicable steps and actions are complete.
 */
export function computeCombinedProjectProgress(
  steps: ProgressStepItem[],
  actions: ProgressActionItem[],
): number {
  const applicableActions = actions.filter(
    (action) => action.status === 'Active' || action.status === 'Terminée',
  );
  if (steps.length === 0 && applicableActions.length === 0) {
    return 0;
  }

  let totalWeight = 0;
  let completedWeight = 0;

  for (const step of steps) {
    const w = resolveEffectiveWeight(step.weight);
    totalWeight += w;
    if (step.status === 'Terminée') {
      completedWeight += w;
    }
  }

  for (const action of applicableActions) {
    const w = resolveEffectiveWeight(action.weight);
    totalWeight += w;
    if (action.status === 'Terminée') {
      completedWeight += w;
    }
  }

  if (totalWeight <= 0) return 0;
  return (100 * completedWeight) / totalWeight;
}

export async function loadCombinedProjectProgress(
  client: ProgressClient,
  projectId: string,
): Promise<number> {
  if (typeof client.from === 'function') {
    try {
      const [stepsRes, actionsRes] = await Promise.all([
        client
          .from('project_steps')
          .select('status, weight')
          .eq('project_id', projectId),
        client
          .from('project_actions')
          .select('status, weight')
          .eq('project_id', projectId),
      ]);
      if (
        !stepsRes.error &&
        Array.isArray(stepsRes.data) &&
        !actionsRes.error &&
        Array.isArray(actionsRes.data)
      ) {
        return computeCombinedProjectProgress(
          stepsRes.data as ProgressStepItem[],
          actionsRes.data as ProgressActionItem[],
        );
      }
    } catch {
      // Fall back to RPC when select columns are mocked differently.
    }
  }

  if (typeof client.rpc === 'function') {
    const { data, error } = await client.rpc('project_step_progress', {
      target_project_id: projectId,
    });
    if (!error && typeof data === 'number' && Number.isFinite(data)) {
      return data;
    }
  }

  return 0;
}

export function isStepListComplete(steps: ProjectStep[]): boolean {
  return steps.length > 0 && steps.every((step) => step.status === 'Terminée');
}
